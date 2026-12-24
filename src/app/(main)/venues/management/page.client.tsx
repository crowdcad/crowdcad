// app/venues/management/page.client.tsx

'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import VenueDetailsFields, { VenueDescriptionField, cleanVenueDetails, type VenueDetails } from '@/components/venues/venuedetailsfields';
import type { PlaceResult } from '@/lib/geo/geocode';
import { SettingsBlock } from '@/components/settings/blocks';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/hooks/useauth';
import { dbService, storageService } from '@/lib/services';
import type { Post, Venue, Equipment, EquipmentStatus, Layer, GeoBounds, Zone, Vehicle, DefaultHospital } from '@/app/types';
import { withMember } from '@/extensions';
import { useMapFocus } from '@/hooks/useMapFocus';
import { isPointWithinRect, pixelToPercent } from '@/lib/markerUtils';
import { hasDuplicateLocationName, isClinicPost } from '@/lib/clinics';
import { hasDuplicateZoneName } from '@/lib/zones';
import { isStandardPost, withStandard } from '@/lib/standardPosts';
import { getNextZoneColor } from '@/lib/zoneColors';
import { clipOutside, clipOutsideCoords, readNoOverlapPref, writeNoOverlapPref } from '@/lib/zoneClip';
import { randomId, stripUndefined } from '@/lib/utils';
import { newEventCreatePath } from '@/lib/newEvent';
import { useZoomPan } from '@/hooks/useZoomPan';
import { MAP_CHECKER_BG } from '@/lib/mapStyles';
import { isGeoLayer, layerArea } from '@/lib/geo/layers';
import { postAt, withCoordinates, zonePointsFor, type LatLng } from '@/lib/geo/positions';
import NewLayerModal from '@/components/modals/venue/newlayer';
import GeoJsonImportModal from '@/components/modals/venue/geojsonimport';
import LocationEditModal from '@/components/modals/venue/locationedit';
import ZoneEditModal from '@/components/modals/venue/zoneedit';
import EquipmentManagementSection from '@/components/venue-management/EquipmentManagementSection';
import VehicleManagementSection from '@/components/venue-management/VehicleManagementSection';
import { renameVehicleIn, venueVehicles } from '@/lib/vehicles';
import LayerControlBar from '@/components/venue-management/LayerControlBar';
import MarkerModeToggleButton from '@/components/venue-management/MarkerModeToggleButton';
import AreaModeToggleButton from '@/components/venue-management/AreaModeToggleButton';
import PendingMarkerDialog from '@/components/venue-management/PendingMarkerDialog';
import FinishAreaButton from '@/components/venue-management/FinishAreaButton';
import PlaceOnMapButton, { focusPlaceOnMap } from '@/components/venue-management/PlaceOnMapButton';
import { ImageCrosshair } from '@/components/geo/Crosshair';
import PendingZoneDialog from '@/components/venue-management/PendingZoneDialog';
import VenueMapZones from '@/components/venue-management/VenueMapZones';
import MarkerPlacementInstruction from '@/components/venue-management/MarkerPlacementInstruction';
import VenueMapMarker from '@/components/venue-management/VenueMapMarker';
import AreaVertex, { MIN_AREA_POINTS } from '@/components/geo/AreaVertex';
import { usePolygonDraft } from '@/hooks/usePolygonDraft';
import MapZoomControls from '@/components/ui/map-zoom-controls';
import MapPanSurface from '@/components/ui/map-pan-surface';
import { VenueMapWithPosts } from '@/components/modals/event/venuemapmodal';
import { geoEquipmentPins } from '@/components/dispatch/geoPins';
import { venueStepsDone } from '@/lib/venueSetup';
import { WizardShell, StepProgress, ReviewColumns, NavButton, type WizardStep, type ReviewColumn } from '@/components/wizard';
import {
  Button,
  Checkbox,
  Input,
  Card,
  Tooltip,
} from '@heroui/react';
import {
  MapPin,
  Plus,
  Trash2,
  Edit2,
  MapPinned,
  CircleHelp,
  HousePlus,
} from '@/components/ui/icons';
import OfflineMapsRow from '@/components/venue-management/OfflineMapsRow';
import LayerStepButton from '@/components/ui/layer-step-button';
import { SMALL_FIELD_CLASSNAMES } from '@/components/ui/fieldClassNames';
import { useIsMobile } from '@/hooks/use-mobile';
import SetupOnComputer from '@/components/layout/setup-on-computer';


// Real-world maps (P8, D64): the Map alignment step and the drawn-area map
// source. Loaded on demand, so the live map's code stays out of this page's
// first load.
const MapAlignmentStep = dynamic(() => import('@/components/venue-management/MapAlignmentStep'), { ssr: false });
const AreaEditor = dynamic(() => import('@/components/geo/AreaEditor'), { ssr: false });
const GeoLayerMap = dynamic(() => import('@/components/geo/GeoLayerMap'), { ssr: false });

// Props: none required for this page

/** The name of a layer drawn on the live map (no image), which needs none of its own. */
const CUSTOM_AREA_LAYER_NAME = 'Custom Map Area';

/** Steps packs add to venue setup (before Review), and the venue fields those steps keep. */
const PACK_STEPS = withMember('venueCreate').flatMap((e) => e.venueCreate.steps ?? []);
const PACK_VENUE_FIELDS = PACK_STEPS.flatMap((s) => s.fields ?? []);

interface EquipmentWithLocation extends Equipment {
  locationId?: string;
}

export default function VenueManagementPageClient() {
  // Setup needs a big screen: phones get a note instead.
  const isPhone = useIsMobile();
  const router = useRouter();
  const searchParams = useSearchParams();
  const venueId = searchParams.get('venueId');
  // Firebase
  const { user } = useAuth();
  const userId = user?.uid;


  // Local state
  const [venueData, setVenueData] = useState<{
    name: string;
    equipment: EquipmentWithLocation[];
    layers: Layer[];
    offlineMaps: boolean;
    vehiclesEnabled: boolean;
    vehicles: Vehicle[];
    defaultHospitals: DefaultHospital[];
    /** Description, address, contact info and leads, for the venue's overview. */
    details: VenueDetails;
    /** Fields that packs' venue setup steps keep (VenueSetupStep.fields), by name. */
    packFields: Record<string, unknown>;
  }>({
    name: '',
    equipment: [],
    layers: [{ id: randomId(), name: 'Floor 1', posts: [], mapUrl: undefined }],
    offlineMaps: false,
    vehiclesEnabled: false,
    vehicles: [],
    defaultHospitals: [],
    details: { description: '', address: '', contactInfo: '', leads: [] },
    packFields: {},
  });

  const [currentLayer, setCurrentLayer] = useState(0);

  const [isUploading, setIsUploading] = useState(false);

  // Marker placement mode
  const [isAddMarkerMode, setIsAddMarkerMode] = useState(false);

  // Active marker being named
  const [pendingMarker, setPendingMarker] = useState<{
    x: number;
    y: number;
    layerIdx: number;
    postIdx: number;
  } | null>(null);
  const [markerNameInput, setMarkerNameInput] = useState('');
  const [markerIsClinicInput, setMarkerIsClinicInput] = useState(false);

  // Area (zone) placement mode
  const [isAddAreaMode, setIsAddAreaMode] = useState(false);

  // Zone currently being drawn — points accumulate on each map click while
  // isDrawing is true; closing the loop flips isDrawing false and opens the
  // naming dialog, mirroring pendingMarker's place-then-name flow. The points
  // live in usePolygonDraft (Ctrl+Z / Ctrl+Shift+Z, click a point then Delete);
  // pendingZone is derived from it in the shape the rest of this page reads.
  const [zoneDraftMeta, setZoneDraftMeta] = useState<{ layerIdx: number; geo: boolean } | null>(null);
  const zoneDraft = usePolygonDraft<{ x: number; y: number } | LatLng>(undefined, isAddAreaMode);
  const { reset: resetZoneDraft } = zoneDraft;
  const pendingZone = useMemo<{
    points: { x: number; y: number }[];
    /** Set when the zone is drawn on the live map (a geo layer): its vertices in coordinates. */
    coords?: LatLng[];
    layerIdx: number;
    isDrawing: boolean;
  } | null>(() => {
    if (!zoneDraftMeta || !zoneDraft.points.length) return null;
    const { layerIdx, geo } = zoneDraftMeta;
    return geo
      ? { points: [], coords: zoneDraft.points as LatLng[], layerIdx, isDrawing: !zoneDraft.closed }
      : { points: zoneDraft.points as { x: number; y: number }[], layerIdx, isDrawing: !zoneDraft.closed };
  }, [zoneDraftMeta, zoneDraft.points, zoneDraft.closed]);
  const [zoneNameInput, setZoneNameInput] = useState('');
  const [zoneColorInput, setZoneColorInput] = useState('');
  const [zoneIsDispatchZoneInput, setZoneIsDispatchZoneInput] = useState(false);
  // "Keep out of other areas" for new areas, remembered on this device (src/lib/zoneClip.ts).
  const [zoneNoOverlap, setZoneNoOverlap] = useState(false);
  useEffect(() => setZoneNoOverlap(readNoOverlapPref()), []);
  const setNoOverlap = (on: boolean) => {
    setZoneNoOverlap(on);
    writeNoOverlapPref(on);
    setZoneClipError(null);
  };
  const [zoneClipError, setZoneClipError] = useState<string | null>(null);
  const [hoverZoneId, setHoverZoneId] = useState<string | null>(null);

  // Inputs
  const [equipmentInput, setEquipmentInput] = useState('');
  const [locationInput, setLocationInput] = useState('');
  // Locations added by name are also standard posts while this is on (it stays on between adds).
  const [addAsPost, setAddAsPost] = useState(false);

  // File upload (optional map)
  const [mapFile, setMapFile] = useState<File | null>(null);

  // Image preview
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Refs for image geometry
  const imgRef = useRef<HTMLImageElement | null>(null);
  const imgContainerRef = useRef<HTMLDivElement | null>(null);
  const markerInputRef = useRef<HTMLInputElement | null>(null);
  const zoneNameInputRef = useRef<HTMLInputElement | null>(null);

  // Hidden file input for map upload/replace
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const {
    scale,
    position,
    isPanning,
    setScale,
    setPosition,
    handleWheel,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    zoomIn,
    zoomOut,
    resetZoom,
  } = useZoomPan({
    // Was 1 — the same as the initial fit-to-width scale, so there was no
    // room to zoom out at all once a map image loaded. 0.5 matches the
    // dispatch board's own Map tab (VenueMapTab), letting this map zoom out
    // past its initial fit the same way that one does.
    minScale: 0.5,
    maxScale: 5,
    disablePan: () => isAddMarkerMode || isAddAreaMode || !!movingPost || draggingIdx !== null,
  });

  // Separate pan/zoom state for the read-only map panel shown on the
  // Equipment and Review steps (mirrors the event creation page's own map
  // panel exactly, including its "simple unclamped pan" behavior) — kept
  // independent of the interactive editing map's own zoom/pan above so
  // switching steps never carries marker-placement mode or drag state into
  // a plain reference view.
  const readOnlyImgRef = useRef<HTMLImageElement | null>(null);
  const readOnlyView = useZoomPan({ minScale: 0.5, maxScale: 3 });

  // Drag/hover
  const [pendingLayer, setPendingLayer] = useState<number | null>(null);

  // Drag/hover
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [hoverId, setHoverId] = useState<number | null>(null);

  // Image aspect ratio
  const [, setAspectRatio] = useState(1);

  // New layer modal
  const [isNewLayerModalOpen, setIsNewLayerModalOpen] = useState(false);

  // GIS (GeoJSON) import modal
  const [isGeoJsonImportModalOpen, setIsGeoJsonImportModalOpen] = useState(false);

  // Location edit modal
  const [isLocationEditModalOpen, setIsLocationEditModalOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState<{ layerIdx: number; postIdx: number } | null>(null);

  // Zone (area) edit modal
  const [isZoneEditModalOpen, setIsZoneEditModalOpen] = useState(false);
  const [editingZone, setEditingZone] = useState<{ layerIdx: number; zoneIdx: number } | null>(null);

  // Equipment editing state
  const [editingEquipmentIndex, setEditingEquipmentIndex] = useState<number | null>(null);
  const [equipmentEditInput, setEquipmentEditInput] = useState('');

  // Map alignment only applies to map images; a venue with none (no map, or only drawn areas) skips it.
  const hasMapImage = venueData.layers.some((l) => !!l.mapUrl) || !!mapFile;
  const STEP_ORDER: string[] = ['basics', 'map', ...(hasMapImage ? ['align'] : []), 'locations', 'equipment', 'vehicles', ...PACK_STEPS.map((s) => s.id), 'review'];
  const [currentStepId, setCurrentStepId] = useState<string>('basics');
  // Steps done so far: by earlier saves of this venue, and looked at in this visit. Saved with the venue.
  const [stepsDone, setStepsDone] = useState<string[]>([]);
  const visitedSteps = useRef(new Set<string>());
  useEffect(() => { visitedSteps.current.add(currentStepId); }, [currentStepId]);
  // Where the address picked in Venue Configuration is, so the Map steps open there (not saved).
  const [addressPlace, setAddressPlace] = useState<PlaceResult | null>(null);

  // The venue as packs' settings and steps see it: its own fields plus the fields their steps keep.
  const packVenue = useMemo(() => {
    const { packFields, ...own } = venueData;
    return { ...own, ...packFields } as unknown as Partial<Venue> & Record<string, unknown>;
  }, [venueData]);
  const setPackVenue = useCallback(
    (update: (prev: Partial<Venue> & Record<string, unknown>) => Record<string, unknown>) =>
      setVenueData((prev) => {
        const { packFields, ...own } = prev;
        const changed = update({ ...own, ...packFields } as unknown as Partial<Venue> & Record<string, unknown>);
        const next = { ...prev, packFields: { ...prev.packFields } };
        for (const [k, v] of Object.entries(changed)) {
          if (PACK_VENUE_FIELDS.includes(k)) next.packFields[k] = v;
          else (next as unknown as Record<string, unknown>)[k] = v;
        }
        return next;
      }),
    []
  );


  // One local URL per chosen map file. Making it inside the preview effect
  // below created a new URL (and reset zoom/pan) on every layer change,
  // e.g. each marker edit or TAK alignment point, while a new image was
  // still unsaved; anything keyed by the image URL then started over.
  const mapFileUrl = useMemo(() => (mapFile ? URL.createObjectURL(mapFile) : null), [mapFile]);
  useEffect(() => {
    if (!mapFileUrl) return;
    // Reset zoom/pan when a new image is chosen
    setScale(1);
    setPosition({ x: 0, y: 0 });
    return () => URL.revokeObjectURL(mapFileUrl);
  }, [mapFileUrl, setPosition, setScale]);

  // Update preview when a new map file is selected
  useEffect(() => {
    setPreviewUrl(mapFileUrl && pendingLayer === currentLayer ? mapFileUrl : venueData.layers[currentLayer]?.mapUrl || null);
  }, [mapFileUrl, pendingLayer, currentLayer, venueData.layers]);

  // Auto-focus marker name input when pending marker is set
  useEffect(() => {
    if (pendingMarker && markerInputRef.current) {
      markerInputRef.current.focus();
    }
  }, [pendingMarker]);

  // Auto-focus zone name input once its polygon is closed and awaiting a name
  useEffect(() => {
    if (pendingZone && !pendingZone.isDrawing && zoneNameInputRef.current) {
      zoneNameInputRef.current.focus();
    }
  }, [pendingZone]);

  // Escape cancels an in-progress area drawing (or a closed one still
  // awaiting a name) the same way it already cancels the naming dialog's
  // own input via PendingZoneDialog's onKeyDown — this covers Escape
  // pressed anywhere while drawing, not just while the input is focused.
  // Only clicking the first point's open circle completes an area (AreaVertex).
  useEffect(() => {
    if (!pendingZone) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        resetZoneDraft();
        setZoneDraftMeta(null);
        setZoneNameInput('');
        setZoneColorInput('');
        setZoneIsDispatchZoneInput(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingZone, resetZoneDraft]);

  // Load venue data if editing
  useEffect(() => {
    if (venueId && userId) {
      const loadVenue = async () => {
        try {
          const venueDoc = await dbService.getDocument<Venue & { layers?: Layer[] }>('venues', venueId);
          if (venueDoc.exists && venueDoc.data) {
            const venue = venueDoc.data;
            let layers: Layer[];
            if (venue.layers && venue.layers.length > 0) {
              layers = venue.layers;
            } else {
              // Backward compatibility: create single layer from old format
              layers = [{
                id: randomId(),
                name: 'Main',
                posts: venue.posts || [],
                mapUrl: venue.mapUrl,
              }];
            }
            setVenueData({
              name: venue.name,
              equipment: venue.equipment || [],
              layers,
              offlineMaps: !!venue.offlineMaps,
              vehiclesEnabled: !!venue.vehiclesEnabled,
              vehicles: venue.vehicles || [],
              defaultHospitals: venue.defaultHospitals || [],
              details: {
                description: venue.description ?? '',
                address: venue.address ?? '',
                contactInfo: venue.contactInfo ?? '',
                leads: venue.leads ?? [],
              },
              packFields: Object.fromEntries(
                PACK_VENUE_FIELDS.filter((f) => (venue as unknown as Record<string, unknown>)[f] !== undefined).map((f) => [f, (venue as unknown as Record<string, unknown>)[f]])
              ),
            });
            setStepsDone(venueStepsDone({ ...venue, layers }));
            setCurrentLayer(0);
          }
        } catch (error) {
          console.error('Error loading venue:', error);
          alert('Failed to load venue data');
        }
      };
      loadVenue();
    }
  }, [venueId, userId]);

  // File name from mapFile or mapUrl
  const mapFileName = useMemo(() => {
    if (mapFile?.name && pendingLayer === currentLayer) return mapFile.name;
    const currentMapUrl = venueData.layers[currentLayer]?.mapUrl;
    if (currentMapUrl) {
      try {
        const u = new URL(currentMapUrl);
        const filename = u.pathname.split('/').pop() || '';
        const parts = filename.split('_');
        if (parts.length > 1) {
          return decodeURIComponent(parts.slice(1).join('_'));
        } else {
          return decodeURIComponent(filename);
        }
      } catch {
        const s = currentMapUrl.split('?')[0];
        const filename = s.substring(s.lastIndexOf('/') + 1);
        const parts = filename.split('_');
        if (parts.length > 1) {
          return decodeURIComponent(parts.slice(1).join('_'));
        } else {
          return decodeURIComponent(filename);
        }
      }
    }
    return '';
  }, [mapFile, pendingLayer, currentLayer, venueData.layers]);

  // Controlled input change
  const handleChange = (value: string) => {
    setVenueData((prev) => ({ ...prev, name: value }));
  };

  // Rows in the Locations and Equipment lists point their item out on the map beside them, as the dispatch map does.
  const postFocus = useMapFocus();
  const equipmentFocus = useMapFocus();

  // Location names must be distinct: teams are dispatched to a location by its name.
  const [locationError, setLocationError] = useState<string | null>(null);
  const [markerNameError, setMarkerNameError] = useState<string | null>(null);
  const duplicateLocationText = (name: string) => `There is already a location called ${name.trim()}. Give each location its own name.`;

  // All posts from all layers
  const allPosts = venueData.layers.flatMap((layer, layerIdx) =>
    layer.posts.map((post, postIdx) => ({ post, layerIdx, postIdx, layerName: layer.name }))
  );

  // All zones from all layers
  const allZones = venueData.layers.flatMap((layer, layerIdx) =>
    (layer.zones || []).map((zone, zoneIdx) => ({ zone, layerIdx, zoneIdx, layerName: layer.name }))
  );

  // Location names offered as an equipment item's default location — the
  // same location the event builder pre-fills from when that item is added
  // to an event, and can still be adjusted from there.
  const locationOptions = Array.from(
    new Set(allPosts.map((item) => (typeof item.post === 'string' ? item.post : item.post.name)).filter(Boolean))
  );
  // Equipment can also live on a vehicle, while vehicles are on (src/lib/vehicles.ts).
  const shownVehicles = venueVehicles(venueData);
  const equipmentLocationOptions = [...locationOptions, ...shownVehicles.map((v) => v.name)];

  // Vehicles
  const addVehicle = (name: string) => {
    if (venueData.vehicles.some((v) => v.name.toLowerCase() === name.toLowerCase())) return;
    setVenueData((prev) => ({ ...prev, vehicles: [...prev.vehicles, { id: randomId(), name }] }));
  };
  const renameVehicle = (index: number, name: string) => {
    setVenueData((prev) => {
      const from = prev.vehicles[index]?.name;
      if (!from || prev.vehicles.some((v, i) => i !== index && v.name.toLowerCase() === name.toLowerCase())) return prev;
      return {
        ...prev,
        vehicles: prev.vehicles.map((v, i) => (i === index ? { ...v, name } : v)),
        equipment: renameVehicleIn(prev.equipment, from, name),
      };
    });
  };
  const removeVehicle = (index: number) => {
    setVenueData((prev) => {
      const vehicle = prev.vehicles[index];
      if (!vehicle) return prev;
      // Its equipment stays where the vehicle was kept.
      return {
        ...prev,
        vehicles: prev.vehicles.filter((_, i) => i !== index),
        equipment: prev.equipment.map((e) => (e.location === vehicle.name ? { ...e, location: vehicle.location } : e)),
      };
    });
  };
  const setVehicleLocation = (index: number, location: string | undefined) => {
    setVenueData((prev) => ({ ...prev, vehicles: prev.vehicles.map((v, i) => (i === index ? { ...v, location } : v)) }));
  };
  const setVehicleEquipment = (index: number, equipmentIds: string[]) => {
    setVenueData((prev) => {
      const vehicle = prev.vehicles[index];
      if (!vehicle) return prev;
      return {
        ...prev,
        equipment: prev.equipment.map((e) => {
          if (equipmentIds.includes(e.id)) return { ...e, location: vehicle.name };
          return e.location === vehicle.name ? { ...e, location: vehicle.location } : e;
        }),
      };
    });
  };

  // Equipment
  const addEquipment = () => {
    const name = equipmentInput.trim();
    if (!name) return;
    const newItem: EquipmentWithLocation = {
      id: randomId(),
      name,
      status: 'Available' as EquipmentStatus,
    };
    setVenueData((prev) => ({ ...prev, equipment: [...prev.equipment, newItem] }));
    setEquipmentInput('');
  };

  const removeEquipment = (index: number) => {
    setVenueData((prev) => ({
      ...prev,
      equipment: prev.equipment.filter((_, i) => i !== index),
    }));
  };

  const startEditEquipment = (index: number) => {
    setEditingEquipmentIndex(index);
    setEquipmentEditInput(venueData.equipment[index].name);
  };

  const saveEquipmentEdit = () => {
    if (editingEquipmentIndex === null) return;
    const newName = equipmentEditInput.trim();
    if (!newName) return;
    setVenueData((prev) => {
      const updated = [...prev.equipment];
      updated[editingEquipmentIndex] = { ...updated[editingEquipmentIndex], name: newName };
      return { ...prev, equipment: updated };
    });
    setEditingEquipmentIndex(null);
    setEquipmentEditInput('');
  };

  const cancelEquipmentEdit = () => {
    setEditingEquipmentIndex(null);
    setEquipmentEditInput('');
  };

  const setEquipmentLocation = (index: number, location: string | undefined) => {
    setVenueData((prev) => {
      const updated = [...prev.equipment];
      updated[index] = { ...updated[index], location };
      return { ...prev, equipment: updated };
    });
  };

  // Add location without map
  const addTextLocation = () => {
    const val = locationInput.trim();
    if (!val) return;
    if (hasDuplicateLocationName(val, allPosts)) {
      setLocationError(duplicateLocationText(val));
      return;
    }
    setLocationError(null);
    const newPost: Post = {
      name: val,
      x: null,
      y: null,
      ...(addAsPost ? { standard: true } : {}),
    };
    setVenueData((prev) => {
      const newLayers = [...prev.layers];
      newLayers[currentLayer] = {
        ...newLayers[currentLayer],
        posts: [...newLayers[currentLayer].posts, newPost],
      };
      return { ...prev, layers: newLayers };
    });
    setLocationInput('');
  };

  // Handle map click for area (zone) drawing — routes here instead of
  // handleImageClick's marker-placement branch whenever area mode is active.
  const handleAreaImageClick = (evt: React.MouseEvent<HTMLDivElement>) => {
    const img = imgRef.current;
    if (!img) return;

    const rect = img.getBoundingClientRect();
    if (!isPointWithinRect(evt.clientX, evt.clientY, rect)) return;

    addAreaPoint(pixelToPercent(evt.clientX, evt.clientY, rect));
  };

  const addAreaPoint = ({ x, y }: { x: number; y: number }) => {
    if (!pendingZone) {
      // Assigned now, not at closing, so the in-progress dots can render in
      // this zone's actual color instead of a placeholder.
      setZoneColorInput(getNextZoneColor(venueData.layers[currentLayer]?.zones || []));
      setZoneDraftMeta({ layerIdx: currentLayer, geo: false });
      zoneDraft.reset([{ x, y }]);
      return;
    }

    if (!pendingZone.isDrawing) return;

    zoneDraft.add({ x, y });
  };

  // Clicking the first point's open circle (AreaVertex) completes the area
  // and opens the naming dialog; the only way to complete one.
  const completePendingZone = () => zoneDraft.close();

  // Confirm the pending zone's name/color/dispatch-zone flag
  const confirmZoneName = () => {
    if (!pendingZone) return;

    const name = zoneNameInput.trim();
    if (!name || (pendingZone.coords ?? pendingZone.points).length < 3) {
      cancelZoneDrawing();
      return;
    }

    if (zoneIsDispatchZoneInput && hasDuplicateZoneName(name, allZones)) {
      alert('Another dispatch zone already uses this name. Give each dispatch zone a unique name.');
      return;
    }

    // "Keep out of other areas": the outline is cut back around the layer's other areas.
    const others = venueData.layers[pendingZone.layerIdx]?.zones || [];
    let coords = pendingZone.coords;
    let points = pendingZone.points;
    if (zoneNoOverlap && others.length) {
      if (coords) {
        const clipped = clipOutsideCoords(coords, others.flatMap((z) => (z.coords ? [z.coords] : [])));
        if (!clipped) return setZoneClipError('This area is inside other areas. Draw it outside them, or untick Keep out of other areas.');
        coords = clipped;
      } else {
        const clipped = clipOutside(points, others.map((z) => z.points));
        if (!clipped) return setZoneClipError('This area is inside other areas. Draw it outside them, or untick Keep out of other areas.');
        points = clipped;
      }
    }
    setZoneClipError(null);

    const newZone: Zone = {
      id: randomId(),
      name,
      color: zoneColorInput || getNextZoneColor(venueData.layers[pendingZone.layerIdx]?.zones || []),
      points: coords ? zonePointsFor(coords, layersForMapDisplay[pendingZone.layerIdx]) : points,
      ...(coords ? { coords } : {}),
      isDispatchZone: zoneIsDispatchZoneInput,
    };

    setVenueData((prev) => {
      const newLayers = [...prev.layers];
      const layer = newLayers[pendingZone.layerIdx];
      newLayers[pendingZone.layerIdx] = { ...layer, zones: [...(layer.zones || []), newZone] };
      return { ...prev, layers: newLayers };
    });

    resetZoneDraft();
    setZoneDraftMeta(null);
    setZoneNameInput('');
    setZoneColorInput('');
    setZoneIsDispatchZoneInput(false);
  };

  // Cancel area drawing/naming without saving anything
  const cancelZoneDrawing = () => {
    resetZoneDraft();
    setZoneDraftMeta(null);
    setZoneNameInput('');
    setZoneColorInput('');
    setZoneIsDispatchZoneInput(false);
    setZoneClipError(null);
  };

  const removeZone = (layerIdx: number, zoneIdx: number) => {
    setVenueData((prev) => {
      const newLayers = [...prev.layers];
      newLayers[layerIdx] = {
        ...newLayers[layerIdx],
        zones: (newLayers[layerIdx].zones || []).filter((_, i) => i !== zoneIdx),
      };
      return { ...prev, layers: newLayers };
    });
  };

  const renameZone = (layerIdx: number, zoneIdx: number) => {
    setEditingZone({ layerIdx, zoneIdx });
    setIsZoneEditModalOpen(true);
  };

  const handleEditZone = (name: string, color: string, isDispatchZone: boolean) => {
    if (!editingZone) return;
    const { layerIdx, zoneIdx } = editingZone;

    if (isDispatchZone && hasDuplicateZoneName(name, allZones, { layerIdx, zoneIdx })) {
      alert('Another dispatch zone already uses this name. Give each dispatch zone a unique name.');
      return;
    }

    setVenueData((prev) => {
      const newLayers = [...prev.layers];
      const zones = [...(newLayers[layerIdx].zones || [])];
      zones[zoneIdx] = { ...zones[zoneIdx], name, color, isDispatchZone };
      newLayers[layerIdx] = { ...newLayers[layerIdx], zones };
      return { ...prev, layers: newLayers };
    });
    setEditingZone(null);
  };

  // Moving a location that's already in the list, or putting one added by name on the map (its Move button), without
  // dragging: the next click or the crosshair's Enter is its new spot.
  const [movingPost, setMovingPost] = useState<{ layerIdx: number; postIdx: number; name: string } | null>(null);
  // Another step or map layer ends it: the spot would be on the wrong map.
  useEffect(() => setMovingPost(null), [currentStepId]);
  useEffect(() => setMovingPost((m) => (m && m.layerIdx !== currentLayer ? null : m)), [currentLayer]);
  const layerHasMap = (layerIdx: number) => {
    const layer = layersForMapDisplay[layerIdx];
    return !!layer && (!!layer.mapUrl || isGeoLayer(layer));
  };
  const startMovingPost = (layerIdx: number, postIdx: number, name: string) => {
    if (movingPost?.layerIdx === layerIdx && movingPost.postIdx === postIdx) return setMovingPost(null);
    if (pendingMarker) cancelMarkerName();
    cancelZoneDrawing();
    setIsAddMarkerMode(false);
    setIsAddAreaMode(false);
    setCurrentLayer(layerIdx);
    setMovingPost({ layerIdx, postIdx, name });
  };
  const placingTask = movingPost ? `move:${movingPost.layerIdx}:${movingPost.postIdx}` : isAddAreaMode ? 'area' : 'marker';
  const finishMovingPost = (place: (post: Exclude<Post, string>) => Post) => {
    if (!movingPost) return;
    const { layerIdx, postIdx, name } = movingPost;
    setVenueData((prev) => {
      const post = prev.layers[layerIdx]?.posts[postIdx];
      if (post === undefined) return prev;
      const moved = place(typeof post === 'string' ? { name: post, x: null, y: null } : post);
      return {
        ...prev,
        layers: prev.layers.map((layer, i) => (i === layerIdx ? { ...layer, posts: layer.posts.map((p, j) => (j === postIdx ? moved : p)) } : layer)),
      };
    });
    setMovingPost(null);
    focusPlaceOnMap(name);
  };

  // Escape stops placing (cancelling an area being drawn or a name being typed comes first, on their own Escape).
  const idlePlacing = (isAddMarkerMode || isAddAreaMode || !!movingPost) && !pendingMarker && !pendingZone;
  useEffect(() => {
    if (!idlePlacing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const toggle = document.querySelector<HTMLElement>('[data-placing-toggle]');
      setIsAddMarkerMode(false);
      setIsAddAreaMode(false);
      setMovingPost(null);
      if (movingPost) focusPlaceOnMap(movingPost.name);
      else toggle?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [idlePlacing, movingPost]);

  // Handle map click for marker placement
  const handleImageClick = (evt: React.MouseEvent<HTMLDivElement>) => {
    if (isAddAreaMode) {
      handleAreaImageClick(evt);
      return;
    }
    if ((!isAddMarkerMode && !movingPost) || isPanning) return;

    const img = imgRef.current;
    if (!img) return;

    const rect = img.getBoundingClientRect();

    if (!isPointWithinRect(evt.clientX, evt.clientY, rect)) {
      return;
    }

    placeOnImage(pixelToPercent(evt.clientX, evt.clientY, rect));
  };

  /** A spot on the image picked by a click or the crosshair. */
  const placeOnImage = ({ x, y }: { x: number; y: number }) => {
    if (isAddAreaMode) return addAreaPoint({ x, y });
    if (movingPost) return finishMovingPost((post) => ({ ...post, x, y }));
    if (pendingMarker) return;
    // Create temporary marker
    const newPost: Post = {
      name: '',
      x,
      y,
    };

    setVenueData((prev) => {
      const newLayers = [...prev.layers];
      newLayers[currentLayer] = {
        ...newLayers[currentLayer],
        posts: [...newLayers[currentLayer].posts, newPost],
      };
      return { ...prev, layers: newLayers };
    });
    setPendingMarker({ x, y, layerIdx: currentLayer, postIdx: venueData.layers[currentLayer].posts.length });
    setMarkerNameInput('');
    setMarkerIsClinicInput(false);
  };

  // Confirm marker name
  const confirmMarkerName = () => {
    if (!pendingMarker) return;

    const name = markerNameInput.trim();
    if (!name) {
      // Remove the marker if no name provided
      removePost(pendingMarker.layerIdx, pendingMarker.postIdx);
      setPendingMarker(null);
      setMarkerNameInput('');
      setMarkerIsClinicInput(false);
      return;
    }

    if (hasDuplicateLocationName(name, allPosts, { layerIdx: pendingMarker.layerIdx, postIdx: pendingMarker.postIdx })) {
      setMarkerNameError(duplicateLocationText(name));
      return;
    }
    setMarkerNameError(null);

    setVenueData((prev) => {
      const newLayers = [...prev.layers];
      const copy = [...newLayers[pendingMarker.layerIdx].posts];
      const currentPost = copy[pendingMarker.postIdx];
      if (typeof currentPost !== 'string') {
        const clinicId = markerIsClinicInput ? (currentPost.clinicId || randomId()) : currentPost.clinicId;
        copy[pendingMarker.postIdx] = {
          ...currentPost,
          name,
          isClinic: markerIsClinicInput,
          ...(clinicId ? { clinicId } : {}),
          ...(addAsPost && !markerIsClinicInput ? { standard: true } : {}),
        };
      }
      newLayers[pendingMarker.layerIdx] = { ...newLayers[pendingMarker.layerIdx], posts: copy };
      return { ...prev, layers: newLayers };
    });

    setPendingMarker(null);
    setMarkerNameInput('');
    setMarkerIsClinicInput(false);
  };

  // Cancel marker placement
  const cancelMarkerName = () => {
    setMarkerNameError(null);
    if (pendingMarker) {
      removePost(pendingMarker.layerIdx, pendingMarker.postIdx);
    }
    setPendingMarker(null);
    setMarkerNameInput('');
    setMarkerIsClinicInput(false);
  };

  const removePost = (layerIdx: number, postIdx: number) => {
    setMovingPost(null); // the places after it shift
    setVenueData((prev) => {
      const newLayers = [...prev.layers];
      newLayers[layerIdx] = {
        ...newLayers[layerIdx],
        posts: newLayers[layerIdx].posts.filter((_, i) => i !== postIdx),
      };
      return { ...prev, layers: newLayers };
    });
  };

  /** Marks locations as standard posts (selected by default for a new event here), or unmarks them. */
  const setStandard = (targets: { layerIdx: number; postIdx: number }[], standard: boolean) => {
    setVenueData((prev) => ({
      ...prev,
      layers: prev.layers.map((layer, layerIdx) => ({
        ...layer,
        posts: layer.posts.map((post, postIdx) => (targets.some((t) => t.layerIdx === layerIdx && t.postIdx === postIdx) ? withStandard(post, standard) : post)),
      })),
    }));
  };

  const renamePost = (layerIdx: number, postIdx: number) => {
    setEditingLocation({ layerIdx, postIdx });
    setIsLocationEditModalOpen(true);
  };

  const handleEditLocation = (name: string, newLayerIdx: number, isClinic: boolean) => {
    if (!editingLocation) return;
    const { layerIdx, postIdx } = editingLocation;

    if (hasDuplicateLocationName(name, allPosts, { layerIdx, postIdx })) {
      alert(duplicateLocationText(name));
      return;
    }

    setVenueData((prev) => {
      const newLayers = [...prev.layers];
      const post = newLayers[layerIdx].posts[postIdx];
      if (typeof post === 'string') return prev;
      const clinicId = isClinic ? (post.clinicId || randomId()) : post.clinicId;
      const clinicIdField = clinicId ? { clinicId } : {};
      if (newLayerIdx !== layerIdx) {
        // Move to new layer
        const newPost = { ...post, name, isClinic, ...clinicIdField };
        newLayers[layerIdx].posts.splice(postIdx, 1);
        newLayers[newLayerIdx].posts.push(newPost);
      } else {
        // Same layer, just rename
        newLayers[layerIdx].posts[postIdx] = { ...post, name, isClinic, ...clinicIdField };
      }
      return { ...prev, layers: newLayers };
    });
    setEditingLocation(null);
  };

  const updateLayerName = (name: string) => {
    setVenueData(prev => {
      const newLayers = [...prev.layers];
      newLayers[currentLayer] = { ...newLayers[currentLayer], name };
      return { ...prev, layers: newLayers };
    });
  };

  // Drag markers
  const onMarkerMouseDown =
    (idx: number) => (evt: React.MouseEvent<HTMLDivElement>) => {
      if (pendingMarker) return;

      evt.preventDefault();
      evt.stopPropagation();
      setDraggingIdx(idx);

      const img = imgRef.current;
      if (!img) return;

      const rect = img.getBoundingClientRect();

      const onMove = (e: MouseEvent) => {
        const { x, y } = pixelToPercent(e.clientX, e.clientY, rect);

        setVenueData((prev) => {
          const newLayers = [...prev.layers];
          const copy = [...newLayers[currentLayer].posts];
          const cur = copy[idx];
          if (typeof cur === 'string') return prev;
          copy[idx] = { ...cur, x, y };
          newLayers[currentLayer] = { ...newLayers[currentLayer], posts: copy };
          return { ...prev, layers: newLayers };
        });
      };

      const onUp = () => {
        setDraggingIdx(null);
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    };

  const renderMarkers = () => {
    type CoordinatedPost = {
      name: string;
      x: number;
      y: number;
      isClinic?: boolean;
    };

    // `idx` stays the post's place in the layer: locations added by name have no marker but still count.
    return venueData.layers[currentLayer].posts
      .map((post, idx) => ({ post, idx }))
      .filter((item): item is { post: CoordinatedPost; idx: number } => {
        const { post } = item;
        return (
        typeof post === 'object' &&
        post !== null &&
        'name' in post &&
        typeof post.x === 'number' &&
        typeof post.y === 'number' &&
        post.x !== null &&
        post.y !== null
        );
      })
      .map(({ post, idx }) => {
        const isHover = hoverId === idx;
        const isPending = pendingMarker?.layerIdx === currentLayer && pendingMarker?.postIdx === idx;

        return (
          <VenueMapMarker
            key={idx}
            x={post.x}
            y={post.y}
            name={post.name}
            isClinic={post.isClinic}
            isHover={isHover}
            isSelected={post.name === postFocus.name}
            isPending={isPending}
            isDragging={draggingIdx === idx}
            scale={scale}
            onMouseEnter={() => setHoverId(idx)}
            onMouseLeave={() => setHoverId((cur) => (cur === idx ? null : cur))}
            onMouseDown={onMarkerMouseDown(idx)}
            onClick={(e) => {
              if (isPending) return;
              e.preventDefault();
              e.stopPropagation();
              renamePost(currentLayer, idx);
            }}
          />
        );
      });
  };

  // Create venue
  const handleSubmit = async (e?: React.FormEvent, options?: { createEvent?: boolean }) => {
    e?.preventDefault();

    if (!userId) {
      alert('You must be logged in to save the venue');
      return;
    }

    if (!venueData.name.trim()) {
      alert('Please enter a venue name');
      return;
    }

    if (pendingMarker) {
      alert('Please finish naming the marker or cancel it before saving');
      return;
    }

    setIsUploading(true);
    try {
      let newMapUrl: string | undefined;

      if (mapFile && mapFile.size > 0) {
        newMapUrl = await storageService.uploadFile(`venue_maps/${Date.now()}_${mapFile.name}`, mapFile);
      }

      const equipmentToSave = venueData.equipment.map(({ ...rest }) => rest);

      // Update current layer's mapUrl if new map uploaded
      const updatedLayers = venueData.layers.map((layer, idx) => {
        let layerData = idx === (pendingLayer ?? currentLayer) && newMapUrl ? { ...layer, mapUrl: newMapUrl } : layer;
        // An alignment made against the new image's local preview follows it to its uploaded URL.
        // Compared with the file's own URL, not previewUrl, which is the layer on screen and
        // left the alignment on a dead blob: URL whenever another layer was showing at save.
        if (layerData !== layer && layer.alignment && layer.alignment.mapUrl === mapFileUrl) {
          layerData = { ...layerData, alignment: { ...layer.alignment, mapUrl: newMapUrl! } };
        }
        // On an aligned layer, posts and zones placed on the image also get coordinates (D64).
        layerData = withCoordinates(layerData);
        // Remove undefined properties from each layer
        const filteredLayer: Record<string, unknown> = {};
        Object.entries(layerData).forEach(([key, value]) => {
          if (value !== undefined) {
            filteredLayer[key] = value;
          }
        });
        return filteredLayer;
      });

      const dataToSave: Record<string, unknown> = {
        name: venueData.name.trim(),
        equipment: equipmentToSave,
        offlineMaps: venueData.offlineMaps,
        vehiclesEnabled: venueData.vehiclesEnabled,
        vehicles: venueData.vehicles.map((v) => stripUndefined(v)),
        defaultHospitals: venueData.defaultHospitals.map((h) => stripUndefined(h)),
        ...cleanVenueDetails(venueData.details),
        ...venueData.packFields,
        setupSteps: [...new Set([...stepsDone, ...visitedSteps.current])],
        layers: updatedLayers,
        posts: allPosts.map(item => item.post),
        userId,
      };

      // Only add mapUrl if it exists
      if (venueData.layers?.[0]?.mapUrl) {
        dataToSave.mapUrl = venueData.layers[0].mapUrl;
      }

      const sanitizedDataToSave = stripUndefined(dataToSave);

      let savedVenueId: string;
      if (venueId) {
        await dbService.updateDocument('venues', venueId, sanitizedDataToSave);
        savedVenueId = venueId;
      } else {
        savedVenueId = await dbService.addDocument('venues', sanitizedDataToSave);
      }

      if (options?.createEvent) {
        // The event itself is only written when the builder's setup finishes.
        router.push(newEventCreatePath(savedVenueId));
      } else {
        router.push('/venues/selection');
      }
    } catch (error: unknown) {
      console.error('Error saving venue:', error);
      const message =
        typeof error === 'object' &&
        error !== null &&
        'message' in error &&
        typeof (error as { message?: unknown }).message === 'string'
          ? (error as { message: string }).message
          : 'Unknown error';
      alert(
        message.includes('storage/unauthorized')
          ? 'Save failed: Check storage permissions'
          : `Save failed: ${message}`
      );
    } finally {
      setIsUploading(false);
      setMapFile(null);
      setPendingLayer(null);
    }
  };

  // Handle adding new layer
  const handleAddLayer = async (name: string, file: File) => {
    setIsUploading(true);
    try {
      const mapUrl = await storageService.uploadFile(`venue_maps/${Date.now()}_${file.name}`, file);
      const newLayer: Layer = {
        id: randomId(),
        name,
        mapUrl,
        posts: [],
      };
      const newLayers = [...venueData.layers, newLayer];
      setVenueData(prev => ({
        ...prev,
        layers: newLayers,
      }));
      setCurrentLayer(newLayers.length - 1);
    } catch (error) {
      console.error('Error adding layer:', error);
      alert('Failed to add layer');
    } finally {
      setIsUploading(false);
    }
    setIsNewLayerModalOpen(false);
  };

  // Handle importing a GIS-derived layer (pre-flattened background image +
  // GeoJSON points and/or polygon areas). isClinic posts get a clinicId
  // assigned immediately — same as the manual marker-add flow — since
  // syncClinicsFromVenue only surfaces clinic-flagged posts that already
  // carry one. Zones already carry a stable id from geoJsonToZones, so no
  // equivalent backfill is needed for isDispatchZone zones.
  const handleImportGeoJsonLayer = async (
    name: string,
    imageFile: File,
    posts: Post[],
    zones: Zone[],
    geoBounds: GeoBounds
  ) => {
    // This handler is reachable from two places with different meanings:
    // the empty-map prompt (current layer has no map yet — e.g. the
    // venue's initial "Floor 1" — where the import should fill that layer
    // in place, same as picking a plain image there would) and the
    // LayerControlBar button (current layer already has a map, where it
    // should add a new layer, like Add Layer does). Deciding by whether
    // the current layer already has a mapUrl covers both without a prop.
    const isFillingEmptyLayer = !venueData.layers[currentLayer]?.mapUrl;

    setIsUploading(true);
    try {
      const mapUrl = await storageService.uploadFile(`venue_maps/${Date.now()}_${imageFile.name}`, imageFile);
      const postsWithClinicIds = posts.map((post) =>
        isClinicPost(post) ? { ...post, clinicId: randomId() } : post
      );
      const newLayer: Layer = {
        id: randomId(),
        name,
        mapUrl,
        posts: postsWithClinicIds,
        zones,
        geoBounds,
      };
      if (isFillingEmptyLayer) {
        setVenueData(prev => {
          const newLayers = [...prev.layers];
          newLayers[currentLayer] = newLayer;
          return { ...prev, layers: newLayers };
        });
      } else {
        const newLayers = [...venueData.layers, newLayer];
        setVenueData(prev => ({
          ...prev,
          layers: newLayers,
        }));
        setCurrentLayer(newLayers.length - 1);
      }
    } catch (error) {
      console.error('Error importing GIS layer:', error);
      alert('Failed to import GIS layer');
    } finally {
      setIsUploading(false);
    }
    setIsGeoJsonImportModalOpen(false);
  };

  // Handle deleting layer — a venue always needs at least one layer, so
  // deleting the only one just clears its map (and any pending unsaved
  // upload) instead of removing the layer itself.
  const deleteLayer = () => {
    if (venueData.layers.length <= 1) {
      const confirmReset = window.confirm('This is the only floor. Remove its map and start over?');
      if (!confirmReset) return;
      setVenueData(prev => {
        const newLayers = [...prev.layers];
        newLayers[currentLayer] = { ...newLayers[currentLayer], mapUrl: undefined };
        return { ...prev, layers: newLayers };
      });
      setMapFile(null);
      setPendingLayer(null);
      return;
    }
    const confirmDelete = window.confirm('Are you sure you want to delete this layer?');
    if (!confirmDelete) return;
    setVenueData(prev => {
      const newLayers = prev.layers.filter((_, i) => i !== currentLayer);
      return { ...prev, layers: newLayers };
    });
    setCurrentLayer(Math.max(0, currentLayer - 1));
  };

  const hasMapForStep = Boolean(previewUrl) || !!layerArea(venueData.layers[currentLayer]);
  // A just-uploaded map isn't in venueData.layers yet — it only becomes a
  // real mapUrl there once the venue is saved (handleSubmit uploads it and
  // patches this layer in). The interactive map already shows it via
  // previewUrl (a local object URL); the read-only panel reads mapUrl
  // straight off the layers array, so without this override it would show
  // nothing for the current layer until the venue is actually saved.
  const layersForMapDisplay = previewUrl
    ? venueData.layers.map((layer, idx) => (idx === currentLayer ? { ...layer, mapUrl: previewUrl } : layer))
    : venueData.layers;
  // The Map step always renders full-width (header + its own interactive
  // map), never the half-split every other map-showing step uses.
  const showMapPanel = currentStepId !== 'basics' && currentStepId !== 'map' && currentStepId !== 'align' && currentStepId !== 'review' && !PACK_STEPS.some((st) => st.id === currentStepId);
  const showMapColumn = showMapPanel && hasMapForStep;
  // The interactive editor (place/drag markers) only applies to Locations
  // (placing a location directly on the map); Equipment and Review just
  // need a plain reference view, matching event creation's read-only map
  // panel exactly. The Map step renders its own dedicated interactive map
  // below, outside this left/right split entirely.

  // A layer drawn as an area on the real map instead of an image (P8, D64).
  const currentArea = !venueData.layers[currentLayer]?.mapUrl && !mapFile ? venueData.layers[currentLayer]?.area : undefined;

  // The map/floor-controls header for the Map step: floor name top-left,
  // Add Markers top-right.
  const mapStepHeader = (
    <div className="mb-3 flex items-center justify-between flex-shrink-0">
      <div className="flex items-center gap-2">
        <label className="text-sm font-medium text-surface-light">
          {venueData.name.trim() || 'Venue Map'}
        </label>
        {/* A map drawn on the live map needs no layer name (CUSTOM_AREA_LAYER_NAME). */}
        {!currentArea && <Input aria-label="Layer name"
          value={venueData.layers[currentLayer].name}
          onValueChange={updateLayerName}
          variant="flat"
          size="md"
          classNames={{
            input: 'text-surface-light text-sm outline-none focus:outline-none data-[focus=true]:outline-none',
            inputWrapper: 'rounded-large px-4 pr-6 hover:bg-surface-deep',
          }}
          placeholder="Layer name"
        />}
      </div>
      {previewUrl && (
        <div className="flex gap-2">
          <MarkerModeToggleButton
            isAddMarkerMode={isAddMarkerMode}
            onToggle={() => {
              if (!isAddMarkerMode) cancelZoneDrawing();
              setIsAddAreaMode(false);
              setMovingPost(null);
              setIsAddMarkerMode(!isAddMarkerMode);
            }}
          />
          <AreaModeToggleButton
            isAddAreaMode={isAddAreaMode}
            onToggle={() => {
              if (!isAddAreaMode) {
                if (pendingMarker) cancelMarkerName();
                setIsAddMarkerMode(false);
              } else {
                cancelZoneDrawing();
              }
              setMovingPost(null);
              setIsAddAreaMode(!isAddAreaMode);
            }}
          />
        </div>
      )}
    </div>
  );

  // Simple read-only layer indicator + prev/next nav — used everywhere
  // except the Map step itself, which is the only place layers can be
  // added, replaced, or deleted (via the richer LayerControlBar below).
  const simpleLayerBar = (
    <Card radius="none" className="rounded-b-sm bg-default/40 w-full px-3 py-2 flex-shrink-0">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-surface-light">
          {venueData.layers?.[currentLayer]?.name || 'Main Floor'}
        </span>
        {venueData.layers.length > 1 && (
          <div className="flex items-center gap-2">
            <LayerStepButton to="previous" onPress={() => setCurrentLayer((prev) => Math.max(0, prev - 1))} isDisabled={currentLayer === 0} />
            <span className="text-xs text-surface-light">
              {currentLayer + 1} / {venueData.layers.length}
            </span>
            <LayerStepButton to="next" onPress={() => setCurrentLayer((prev) => Math.min(venueData.layers.length - 1, prev + 1))} isDisabled={currentLayer === venueData.layers.length - 1} />
          </div>
        )}
      </div>
    </Card>
  );

  // Interactive map area (place/drag markers), shared by the Map and
  // Locations steps — same checkerboard/sharp-corner treatment as the
  // read-only panel below, so both read as the same surface. Only the
  // bottom bar differs between the two (see interactiveMapPanel /
  // locationsMapPanel below).
  const interactiveMapTop = (
      <div className="relative w-full flex-1 min-h-0 overflow-hidden rounded-t-sm" style={MAP_CHECKER_BG}>
        <MapPanSurface
          containerRef={imgContainerRef}
          onWheel={handleWheel}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          style={{
            cursor: isAddMarkerMode || isAddAreaMode || movingPost ? 'crosshair' : isPanning ? 'grabbing' : 'grab',
            height: '100%',
          }}
        >
          <div
            className="relative inline-block"
            onClick={handleImageClick}
            style={{
              transform: `scale(${scale}) translate(${position.x / scale}px, ${position.y / scale}px)`,
              transformOrigin: 'left top',
              transition: isPanning ? 'none' : 'transform 0.1s',
            }}
          >
            <Image
              ref={(node) => {
                if (node) {
                  const img = node as unknown as HTMLImageElement;
                  imgRef.current = img;
                }
              }}
              src={previewUrl || ''}
              alt="Venue map"
              width={1200}
              height={900}
              className="block"
              style={{
                display: 'block',
                width: 'auto',
                height: 'auto',
                maxWidth: '100%'
              }}
              unoptimized
              onLoad={(e) => {
                const ratio = e.currentTarget.naturalWidth / e.currentTarget.naturalHeight;
                setAspectRatio(ratio);
              }}
            />
            <VenueMapZones
              zones={venueData.layers[currentLayer].zones || []}
              hoverZoneId={hoverZoneId}
              onZoneMouseEnter={(zone) => setHoverZoneId(zone.id)}
              onZoneMouseLeave={() => setHoverZoneId(null)}
            />
            {pendingZone && pendingZone.points.length > 0 && (
              <>
                {/* Lines/fill only: an SVG stretched to the image's own (usually
                    non-square) aspect ratio is the right way to draw these, since
                    it's the same percent-of-image space the points were captured
                    in. A <circle> in that same stretched space would come out
                    elliptical, not round, which is why the point dots below are
                    plain HTML circles instead. */}
                <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ pointerEvents: 'none' }}>
                  {pendingZone.points.length >= 2 && (
                    <polyline
                      points={pendingZone.points.map((p) => `${p.x},${p.y}`).join(' ') + (!pendingZone.isDrawing ? ` ${pendingZone.points[0].x},${pendingZone.points[0].y}` : '')}
                      fill={pendingZone.isDrawing ? 'none' : (zoneColorInput || '#3b82f6')}
                      fillOpacity={0.25}
                      stroke={zoneColorInput || '#3b82f6'}
                      strokeWidth={2}
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                  {/* Dashed guide from the last placed point back to the first: this is the connection still missing before the area registers. */}
                  {pendingZone.isDrawing && pendingZone.points.length >= 2 && (
                    <line
                      x1={pendingZone.points[pendingZone.points.length - 1].x}
                      y1={pendingZone.points[pendingZone.points.length - 1].y}
                      x2={pendingZone.points[0].x}
                      y2={pendingZone.points[0].y}
                      stroke={zoneColorInput || '#3b82f6'}
                      strokeOpacity={0.6}
                      strokeDasharray="3"
                      strokeWidth={1.5}
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                </svg>
                {/* Point dots (AreaVertex): plain HTML circles positioned by
                    percent (like VenueMapMarker's pins), sized in real pixels so
                    they stay round no matter how the image is stretched. */}
                <div className="absolute inset-0" style={{ pointerEvents: 'none' }}>
                  {pendingZone.isDrawing &&
                    pendingZone.points.map((p, i) => (
                      <div key={i} style={{ position: 'absolute', left: `${p.x}%`, top: `${p.y}%`, transform: 'translate(-50%, -50%)', zIndex: i === 0 ? 1 : undefined }}>
                        <AreaVertex
                          color={zoneColorInput || '#3b82f6'}
                          first={i === 0}
                          onClose={i === 0 && pendingZone.points.length >= MIN_AREA_POINTS ? completePendingZone : undefined}
                          onSelect={() => zoneDraft.select(i)}
                          selected={zoneDraft.selected === i}
                          placing
                        />
                      </div>
                    ))}
                </div>
              </>
            )}
            <div className="absolute inset-0 pointer-events-none">
              {/* While placing a marker or a zone's points, the markers let clicks through to the map. */}
              <div className={`relative w-full h-full ${isAddMarkerMode || isAddAreaMode || movingPost ? 'pointer-events-none [&_*]:!pointer-events-none' : 'pointer-events-auto'}`}>
                {renderMarkers()}
              </div>
            </div>
            <ImageCrosshair
              active={(isAddMarkerMode || isAddAreaMode || !!movingPost) && !pendingMarker && !(pendingZone && !pendingZone.isDrawing)}
              task={placingTask}
              onPlace={placeOnImage}
              onPan={(dx, dy) => setPosition((at) => ({ x: at.x + dx, y: at.y + dy }))}
              scale={scale}
              label="Venue map"
            />
          </div>
        </MapPanSurface>

        {pendingMarker && (
          <PendingMarkerDialog
            markerNameInput={markerNameInput}
            markerInputRef={markerInputRef}
            setMarkerNameInput={(v: string) => {
              setMarkerNameInput(v);
              setMarkerNameError(null);
            }}
            markerIsClinicInput={markerIsClinicInput}
            setMarkerIsClinicInput={setMarkerIsClinicInput}
            onConfirm={confirmMarkerName}
            onCancel={cancelMarkerName}
            error={markerNameError}
          />
        )}

        {pendingZone && !pendingZone.isDrawing && (
          <PendingZoneDialog
            zoneNameInput={zoneNameInput}
            zoneNameInputRef={zoneNameInputRef}
            setZoneNameInput={setZoneNameInput}
            zoneColorInput={zoneColorInput}
            setZoneColorInput={setZoneColorInput}
            zoneIsDispatchZoneInput={zoneIsDispatchZoneInput}
            setZoneIsDispatchZoneInput={setZoneIsDispatchZoneInput}
            onConfirm={confirmZoneName}
            onCancel={cancelZoneDrawing}
            noOverlap={(venueData.layers[pendingZone?.layerIdx ?? -1]?.zones || []).length ? { on: zoneNoOverlap, set: setNoOverlap } : undefined}
            error={zoneClipError}
          />
        )}

        {/* Zoom Controls - Top Right */}
        <MapZoomControls
          onZoomIn={() => zoomIn(0.5)}
          onZoomOut={() => zoomOut(0.5)}
          onReset={resetZoom}
          buttonClassName="bg-surface-deepest/95"
          resetButtonClassName="bg-surface-deepest/95 text-xs px-2"
        />

        {/* Instructions overlay - Top Left */}
        {isAddMarkerMode && !pendingMarker && <MarkerPlacementInstruction />}
        {movingPost && <MarkerPlacementInstruction message={`Click where ${movingPost.name} should be. Esc cancels.`} />}
        {isAddAreaMode && !pendingZone && (
          <MarkerPlacementInstruction message="Click on the map to place the area's first point." />
        )}
        {isAddAreaMode && pendingZone?.isDrawing && pendingZone.points.length < 3 && (
          <MarkerPlacementInstruction message={`${pendingZone.points.length} point${pendingZone.points.length === 1 ? '' : 's'} placed. Add at least ${MIN_AREA_POINTS - pendingZone.points.length} more, then click the open circle to complete the area. Ctrl+Z undoes; click a point and press Delete to remove it.`} />
        )}
        {isAddAreaMode && pendingZone?.isDrawing && pendingZone.points.length >= MIN_AREA_POINTS && (
          <MarkerPlacementInstruction message={`${pendingZone.points.length} points placed. Click the open circle at the first point to complete the area. Ctrl+Z undoes; click a point and press Delete to remove it.`}>
            <FinishAreaButton onPress={completePendingZone} />
          </MarkerPlacementInstruction>
        )}
      </div>
  );

  // Map step: the only place layers can be added, replaced, or deleted.
  const interactiveMapPanel = (
    <div className="flex flex-col h-full">
      {interactiveMapTop}
      <LayerControlBar
        mapFileName={mapFileName}
        onReplaceMap={() => fileInputRef.current?.click()}
        currentLayer={currentLayer}
        totalLayers={venueData.layers.length}
        currentLayerName={venueData.layers?.[currentLayer]?.name || 'Layer'}
        onPreviousLayer={() => setCurrentLayer(currentLayer - 1)}
        onNextLayer={() => setCurrentLayer(currentLayer + 1)}
        onDeleteLayer={deleteLayer}
        onAddLayer={() => setIsNewLayerModalOpen(true)}
        onImportGeoJson={() => setIsGeoJsonImportModalOpen(true)}
      />
    </div>
  );

  // Locations step: same interactive map (placing a location directly on
  // it), but only the simple read-only layer bar — adding/replacing/
  // deleting a layer is Map-step-only.
  const locationsMapPanel = (
    <div className="flex flex-col h-full">
      {interactiveMapTop}
      {simpleLayerBar}
    </div>
  );

  // Read-only map panel for the Equipment and Review steps — same
  // VenueMapWithPosts rendering (proper post/equipment icons) and pan/zoom
  // behavior as the event creation page's own map panel.
  const readOnlyMapPanel = (
    <div className="flex flex-col h-full">
      <div className="relative w-full flex-1 min-h-0 overflow-hidden rounded-t-sm" style={MAP_CHECKER_BG}>
        <VenueMapWithPosts
          layers={layersForMapDisplay}
          currentLayer={currentLayer}
          staff={[]}
          equipment={venueData.equipment}
          vehicles={shownVehicles}
          teamTimers={{}}
          selectedEquipmentName={equipmentFocus.name}
          scale={readOnlyView.scale}
          position={readOnlyView.position}
          isPanning={readOnlyView.isPanning}
          onMouseDown={readOnlyView.handleMouseDown}
          onMouseMove={readOnlyView.handleMouseMove}
          onMouseUp={readOnlyView.handleMouseUp}
          onWheel={readOnlyView.handleWheel}
          imgRef={readOnlyImgRef}
          imageRadiusClassName="rounded-none"
        />
        <MapZoomControls
          onZoomIn={() => readOnlyView.zoomIn(0.25)}
          onZoomOut={() => readOnlyView.zoomOut(0.25)}
          onReset={readOnlyView.resetZoom}
          buttonClassName="bg-surface-deepest/90 backdrop-blur"
          resetButtonClassName="bg-surface-deepest/90 backdrop-blur"
        />
      </div>
      {simpleLayerBar}
    </div>
  );

  // A geo layer (aligned image or drawn area) places and shows locations on the live map (P8, D64).
  const currentDisplayLayer = layersForMapDisplay[currentLayer];
  const currentIsGeo = !!currentDisplayLayer && isGeoLayer(currentDisplayLayer);

  const handleGeoMapClick = (p: LatLng) => {
    if (!currentDisplayLayer) return;
    if (isAddAreaMode) {
      if (!pendingZone) {
        setZoneColorInput(getNextZoneColor(venueData.layers[currentLayer]?.zones || []));
        setZoneDraftMeta({ layerIdx: currentLayer, geo: true });
        zoneDraft.reset([p]);
      } else if (pendingZone.isDrawing) {
        zoneDraft.add(p);
      }
      return;
    }
    if (movingPost) return finishMovingPost((post) => postAt(post, p, currentDisplayLayer));
    if (!isAddMarkerMode || pendingMarker) return;
    const newPost = postAt({ name: '', x: null, y: null }, p, currentDisplayLayer);
    setVenueData((prev) => {
      const newLayers = [...prev.layers];
      newLayers[currentLayer] = { ...newLayers[currentLayer], posts: [...newLayers[currentLayer].posts, newPost] };
      return { ...prev, layers: newLayers };
    });
    setPendingMarker({ x: newPost.x ?? 0, y: newPost.y ?? 0, layerIdx: currentLayer, postIdx: venueData.layers[currentLayer].posts.length });
    setMarkerNameInput('');
    setMarkerIsClinicInput(false);
  };

  const moveGeoPost = (postIdx: number, p: LatLng) => {
    if (!currentDisplayLayer) return;
    setVenueData((prev) => {
      const newLayers = [...prev.layers];
      const posts = [...newLayers[currentLayer].posts];
      const post = posts[postIdx];
      if (!post || typeof post === 'string') return prev;
      posts[postIdx] = postAt(post, p, currentDisplayLayer);
      newLayers[currentLayer] = { ...newLayers[currentLayer], posts };
      return { ...prev, layers: newLayers };
    });
  };

  const geoDrawing = pendingZone?.isDrawing && pendingZone.coords ? pendingZone : null;
  const geoLocationsPanel = currentDisplayLayer ? (
    <div className="flex flex-col h-full">
      <div className="flex flex-shrink-0 flex-wrap items-center gap-2 pb-2">
        <MarkerModeToggleButton
          isAddMarkerMode={isAddMarkerMode}
          onToggle={() => {
            if (!isAddMarkerMode) cancelZoneDrawing();
            setIsAddAreaMode(false);
            setMovingPost(null);
            setIsAddMarkerMode(!isAddMarkerMode);
          }}
        />
        <AreaModeToggleButton
          isAddAreaMode={isAddAreaMode}
          onToggle={() => {
            if (!isAddAreaMode) {
              if (pendingMarker) cancelMarkerName();
              setIsAddMarkerMode(false);
            } else {
              cancelZoneDrawing();
            }
            setMovingPost(null);
            setIsAddAreaMode(!isAddAreaMode);
          }}
        />
        {geoDrawing && geoDrawing.coords!.length >= MIN_AREA_POINTS && <FinishAreaButton onPress={completePendingZone} />}
        <span className="text-xs text-surface-faint" role="status">
          {movingPost
            ? `Click where ${movingPost.name} should be. Esc cancels.`
            : isAddMarkerMode
            ? 'Click anywhere on the map to place a location. Drag a location to move it.'
            : isAddAreaMode
              ? geoDrawing
                ? geoDrawing.coords!.length >= MIN_AREA_POINTS
                  ? `${geoDrawing.coords!.length} points placed. Click the open circle at the first point to complete the area. Ctrl+Z undoes; click a point and press Delete to remove it.`
                  : `${geoDrawing.coords!.length} point${geoDrawing.coords!.length === 1 ? '' : 's'} placed. Add at least ${MIN_AREA_POINTS - geoDrawing.coords!.length} more, then click the open circle to complete the area. Ctrl+Z undoes; click a point and press Delete to remove it.`
                : pendingZone
                  ? ''
                  : 'Click on the map to place the area\'s first point.'
              : 'Drag a location to move it.'}
        </span>
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-t-sm">
        <GeoLayerMap
          className="absolute inset-0"
          layer={currentDisplayLayer}
          fillZones
          // Off while a name is asked for; back on, it takes focus again for the next one.
          onMapClick={(isAddMarkerMode || isAddAreaMode || movingPost) && !pendingMarker && !(pendingZone && !pendingZone.isDrawing) ? handleGeoMapClick : undefined}
          placingTask={placingTask}
          cursor={isAddMarkerMode || isAddAreaMode || movingPost ? 'crosshair' : 'grab'}
          onPostMove={moveGeoPost}
          selectedPostName={postFocus.name}
          draftZone={
            pendingZone?.coords && pendingZone.layerIdx === currentLayer
              ? { coords: pendingZone.coords, color: zoneColorInput || '#3eb1fd', closed: !pendingZone.isDrawing, onClose: completePendingZone, selected: zoneDraft.selected, onSelect: zoneDraft.select }
              : null
          }
        />
        {pendingMarker && (
          <PendingMarkerDialog
            markerNameInput={markerNameInput}
            markerInputRef={markerInputRef}
            setMarkerNameInput={(v: string) => {
              setMarkerNameInput(v);
              setMarkerNameError(null);
            }}
            markerIsClinicInput={markerIsClinicInput}
            setMarkerIsClinicInput={setMarkerIsClinicInput}
            onConfirm={confirmMarkerName}
            onCancel={cancelMarkerName}
            error={markerNameError}
          />
        )}
        {pendingZone && !pendingZone.isDrawing && (
          <PendingZoneDialog
            zoneNameInput={zoneNameInput}
            zoneNameInputRef={zoneNameInputRef}
            setZoneNameInput={setZoneNameInput}
            zoneColorInput={zoneColorInput}
            setZoneColorInput={setZoneColorInput}
            zoneIsDispatchZoneInput={zoneIsDispatchZoneInput}
            setZoneIsDispatchZoneInput={setZoneIsDispatchZoneInput}
            onConfirm={confirmZoneName}
            onCancel={cancelZoneDrawing}
            noOverlap={(venueData.layers[pendingZone?.layerIdx ?? -1]?.zones || []).length ? { on: zoneNoOverlap, set: setNoOverlap } : undefined}
            error={zoneClipError}
          />
        )}
      </div>
      {simpleLayerBar}
    </div>
  ) : null;

  const geoReadOnlyPanel = currentDisplayLayer ? (
    <div className="flex flex-col h-full">
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-t-sm">
        <GeoLayerMap className="absolute inset-0" layer={currentDisplayLayer} extraPins={geoEquipmentPins(currentDisplayLayer, venueData.equipment, shownVehicles, equipmentFocus.name)} />
      </div>
      {simpleLayerBar}
    </div>
  ) : null;

  const rightPanelContent =
    currentStepId === 'locations'
      ? currentIsGeo
        ? geoLocationsPanel
        : locationsMapPanel
      : currentIsGeo
        ? geoReadOnlyPanel
        : readOnlyMapPanel;

  // Half and half: everything short on the left, the description filling the right.
  const basicsStep = (
    <div className="h-full overflow-y-auto px-1 py-2">
      <div className="mx-auto grid min-h-full w-full max-w-6xl gap-x-10 gap-y-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-5">
          <Input
            label="Venue Name"
            placeholder="e.g., Convention Center Hall A"
            value={venueData.name}
            onValueChange={handleChange}
            isRequired
            labelPlacement="outside"
            variant="flat"
            classNames={{
              label: 'text-surface-light font-medium',
              inputWrapper: 'rounded-large px-4 hover:bg-surface-deep',
              input: 'text-surface-light outline-none focus:outline-none data-[focus=true]:outline-none',
            }}
          />
          <VenueDetailsFields value={venueData.details} onChange={(details) => setVenueData((prev) => ({ ...prev, details }))} onPlace={setAddressPlace} />
          {/* Extension packs' venue settings (e.g. default hospitals), saved with the venue. */}
          {withMember('venueCreate').map(({ id, venueCreate: { Settings } }) =>
            Settings ? <Settings key={id} venue={packVenue} setVenue={setPackVenue} layers={venueData.layers} /> : null
          )}
        </div>
        <div className="flex min-h-[16rem] min-w-0 flex-col">
          <VenueDescriptionField value={venueData.details} onChange={(details) => setVenueData((prev) => ({ ...prev, details }))} />
        </div>
      </div>
    </div>
  );

  // A layer drawn as an area on the real map instead of an image (P8, D64).
  const setCurrentArea = (area: Layer['area'] | null) =>
    setVenueData((prev) => ({
      ...prev,
      layers: prev.layers.map((l, i) => {
        if (i !== currentLayer) return l;
        const rest = { ...l };
        delete rest.area;
        if (area) return { ...rest, name: CUSTOM_AREA_LAYER_NAME, area };
        // Back to an image: the floor name it would have had.
        return rest.name === CUSTOM_AREA_LAYER_NAME ? { ...rest, name: `Floor ${i + 1}` } : rest;
      }),
    }));
  // With no image yet the Map step is the real map, opened at the venue's address: click around the venue to
  // draw its area there, or use one of the other ways to add a map in the column beside it. Same AreaEditor
  // in both states, so the first click doesn't remount it.
  const SIDE_ROW = 'flex w-full flex-col items-start gap-0.5 border-b border-surface-liner/60 py-3 text-left transition-colors hover:bg-surface-deep disabled:opacity-50';
  const noImagePanel = (
    <div className="grid h-full min-h-0 gap-6 lg:grid-cols-[minmax(0,1fr)_17rem]">
      <AreaEditor
        className="min-h-0"
        heightClassName="min-h-[320px] flex-1"
        area={currentArea?.polygon.length ? currentArea : undefined}
        onChange={(area) => setCurrentArea(area ?? { polygon: [] })}
        startQuery={venueData.details.address || undefined}
        startAt={addressPlace ?? undefined}
      />
      <SettingsBlock title="Your map">
        <button type="button" className={SIDE_ROW} onClick={() => fileInputRef.current?.click()} data-testid="venue-map-upload">
          <span className="text-sm font-semibold uppercase tracking-wider text-accent">Upload a map image</span>
          <span className="text-sm text-surface-faint">A picture of your venue map. You line it up with the street map on the next step.</span>
        </button>
        <button type="button" className={SIDE_ROW} onClick={() => setIsGeoJsonImportModalOpen(true)}>
          <span className="text-sm font-semibold uppercase tracking-wider text-accent">Import a GIS map</span>
          <span className="text-sm text-surface-faint">With points and areas already placed.</span>
        </button>
        <div className="flex flex-col gap-0.5 border-b border-surface-liner/60 py-3">
          <span className="text-sm font-semibold uppercase tracking-wider text-surface-light">Or draw it here</span>
          <span className="text-sm text-surface-faint">Click around the venue on the map. Nothing else to upload.</span>
        </div>
      </SettingsBlock>
    </div>
  );

  const mapFloorsStep = (
    <div className="flex flex-col h-full">
      {mapStepHeader}
      <div className="flex-1 min-h-0">{previewUrl ? interactiveMapPanel : noImagePanel}</div>
    </div>
  );

  const locationsStep = (
    <div className="flex flex-col h-full">
      <h2 className="mb-2 flex-shrink-0 text-surface-light font-semibold text-xl inline-flex items-center gap-1.5">
        Locations
        <Tooltip content="Places teams can be assigned to and dispatched between during an event (e.g., Main Entrance, First Aid Tent). Pin them on the map, or add by name below. Mark the ones teams are usually posted at as standard posts: a new event here starts with them selected." placement="top">
          <CircleHelp className="w-3.5 h-3.5 text-surface-faint" />
        </Tooltip>
      </h2>
      <div className="flex gap-2 flex-shrink-0">
        <Input aria-label="Location name"
          placeholder="e.g., Main Entrance"
          value={locationInput}
          onValueChange={(v) => {
            setLocationInput(v);
            setLocationError(null);
          }}
          isInvalid={!!locationError}
          errorMessage={locationError ?? undefined}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addTextLocation();
            }
          }}
          variant="flat"
          classNames={SMALL_FIELD_CLASSNAMES}
        />
        <Button
          isIconOnly
          onPress={addTextLocation}
          aria-label="Add location"
          className="flex-shrink-0 bg-accent hover:bg-accent/90 text-accent-foreground"
        >
          <Plus className="h-4 w-4" />
        </Button>
      </div>
      <div className="mt-2 flex flex-shrink-0 flex-wrap items-center justify-between gap-2">
        <Checkbox size="sm" isSelected={addAsPost} onValueChange={setAddAsPost} data-testid="location-add-as-post">
          <span className="text-sm normal-case tracking-normal text-surface-light">Also a standard post</span>
        </Checkbox>
        {allPosts.length > 0 && (
          <span className="flex items-center gap-2 text-xs text-surface-faint" data-testid="standard-posts-summary">
            {allPosts.filter((p) => isStandardPost(p.post)).length} of {allPosts.length} are standard posts
            <Button size="sm" variant="light" className="h-6 min-w-0 px-2 text-xs" onPress={() => setStandard(allPosts, true)} data-testid="standard-posts-all">
              All
            </Button>
            <Button size="sm" variant="light" className="h-6 min-w-0 px-2 text-xs" onPress={() => setStandard(allPosts, false)} data-testid="standard-posts-none">
              None
            </Button>
          </span>
        )}
      </div>
      {allPosts.length > 0 && (
        <div className="mt-3 space-y-2 pr-2 flex-1 min-h-0 overflow-y-auto">
          {allPosts.map((item, idx) => {
            const post = item.post;
            const label = typeof post === 'string' ? post : post.name;
            const hasCoordinates = typeof post === 'object' && post.x !== null && post.y !== null;
            const isPending = pendingMarker?.layerIdx === item.layerIdx && pendingMarker?.postIdx === item.postIdx;

            return (
              <div key={idx} data-testid="location-row" {...postFocus.rowProps(label)} className={`rounded-sm bg-default/40 ${postFocus.isPicked(label) ? 'ring-1 ring-accent' : ''}`}>
                <div className="flex items-center justify-between px-3 py-2">
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    {isClinicPost(post) ? (
                      <HousePlus className="h-4 w-4 flex-shrink-0 text-accent" />
                    ) : hasCoordinates ? (
                      <MapPinned className="h-4 w-4 flex-shrink-0 text-accent" />
                    ) : (
                      <MapPin className="h-4 w-4 flex-shrink-0 text-surface-light" />
                    )}
                    <span className={`text-sm truncate ${isPending ? 'text-status-blue' : 'text-surface-light'}`}>
                      {label}
                    </span>
                    {item.layerName && (
                      <span className="text-xs text-surface-light">({item.layerName})</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {/* Location or standard post: a post is selected by default for a new event here. */}
                    <button
                      type="button"
                      aria-pressed={isStandardPost(post)}
                      aria-label={`${label}: ${isStandardPost(post) ? 'standard post' : 'location only'}. Toggle`}
                      title={isStandardPost(post) ? 'Standard post: selected for new events' : 'Location only. Make it a standard post'}
                      onClick={() => setStandard([item], !isStandardPost(post))}
                      className={`h-6 border px-2 text-[11px] font-semibold uppercase tracking-wide ${isStandardPost(post) ? 'border-accent bg-accent/20 text-accent' : 'border-surface-liner text-surface-faint hover:text-surface-light'}`}
                      data-testid="location-standard-toggle"
                    >
                      {isStandardPost(post) ? 'Post' : 'Location'}
                    </button>
                    {layerHasMap(item.layerIdx) && (
                      <PlaceOnMapButton
                        name={label}
                        onMap={hasCoordinates || (typeof post === 'object' && typeof post.lat === 'number')}
                        isActive={movingPost?.layerIdx === item.layerIdx && movingPost.postIdx === item.postIdx}
                        onPress={() => startMovingPost(item.layerIdx, item.postIdx, label)}
                      />
                    )}
                    {typeof post !== 'string' && (
                      <Button aria-label={`Rename ${typeof post === 'string' ? post : post.name}`}
                        isIconOnly
                        size="sm"
                        radius="full"
                        variant="light"
                        onPress={() => renamePost(item.layerIdx, item.postIdx)}
                        className="min-w-6 w-6 h-6"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    <Button aria-label={`Delete ${typeof post === 'string' ? post : post.name}`}
                      isIconOnly
                      size="sm"
                      radius="full"
                      variant="light"
                      color="danger"
                      onPress={() => removePost(item.layerIdx, item.postIdx)}
                      className="min-w-6 w-6 h-6"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {allZones.length > 0 && (
        <>
          <h3 className="mt-4 mb-2 flex-shrink-0 text-surface-light font-medium text-sm">Areas</h3>
          <div className="space-y-2 pr-2 max-h-48 overflow-y-auto">
            {allZones.map((item) => (
              <div
                key={item.zone.id}
                data-testid="zone-row"
                className={`rounded-sm bg-default/40 ${hoverZoneId === item.zone.id ? 'ring-1 ring-accent' : ''}`}
                onMouseEnter={() => setHoverZoneId(item.zone.id)}
                onMouseLeave={() => setHoverZoneId((cur) => (cur === item.zone.id ? null : cur))}
              >
                <div className="flex items-center justify-between px-3 py-2">
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <span
                      className="h-3.5 w-3.5 flex-shrink-0 rounded-full"
                      style={{ backgroundColor: item.zone.color }}
                    />
                    <span className="text-sm truncate text-surface-light">{item.zone.name}</span>
                    {item.zone.isDispatchZone && (
                      <span className="rounded-full bg-accent/20 px-2 py-0.5 text-[10px] font-medium text-accent flex-shrink-0">
                        Dispatch Zone
                      </span>
                    )}
                    {item.layerName && (
                      <span className="text-xs text-surface-light">({item.layerName})</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button aria-label={`Rename ${item.zone.name}`}
                      isIconOnly
                      size="sm"
                      radius="full"
                      variant="light"
                      onPress={() => renameZone(item.layerIdx, item.zoneIdx)}
                      className="min-w-6 w-6 h-6"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                    </Button>
                    <Button aria-label={`Delete ${item.zone.name}`}
                      isIconOnly
                      size="sm"
                      radius="full"
                      variant="light"
                      color="danger"
                      onPress={() => removeZone(item.layerIdx, item.zoneIdx)}
                      className="min-w-6 w-6 h-6"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );

  const equipmentStep = (
    <div className="h-full flex flex-col">
      <EquipmentManagementSection
        equipmentInput={equipmentInput}
        setEquipmentInput={setEquipmentInput}
        addEquipment={addEquipment}
        equipment={venueData.equipment}
        editingEquipmentIndex={editingEquipmentIndex}
        equipmentEditInput={equipmentEditInput}
        setEquipmentEditInput={setEquipmentEditInput}
        saveEquipmentEdit={saveEquipmentEdit}
        cancelEquipmentEdit={cancelEquipmentEdit}
        startEditEquipment={startEditEquipment}
        removeEquipment={removeEquipment}
        locationOptions={equipmentLocationOptions}
        onSetLocation={setEquipmentLocation}
        rowFocus={equipmentFocus}
      />
    </div>
  );

  const vehiclesStep = (
    <div className="h-full flex flex-col">
      <VehicleManagementSection
        enabled={venueData.vehiclesEnabled}
        setEnabled={(vehiclesEnabled) => setVenueData((prev) => ({ ...prev, vehiclesEnabled }))}
        vehicles={venueData.vehicles}
        equipment={venueData.equipment}
        locationOptions={locationOptions}
        onAdd={addVehicle}
        onRename={renameVehicle}
        onRemove={removeVehicle}
        onSetLocation={setVehicleLocation}
        onSetEquipment={setVehicleEquipment}
      />
    </div>
  );

  const floorsWithMap = venueData.layers.filter((l) => !!l.mapUrl).length + (mapFile ? 1 : 0);
  const reviewColumns: ReviewColumn[] = [
    {
      id: 'basics',
      label: 'Venue Configuration',
      fields: [
        { label: 'Venue name', value: venueData.name.trim() || '(untitled)' },
        ...(venueData.details.address.trim() ? [{ label: 'Address', value: venueData.details.address.trim() }] : []),
        {
          label: 'Leads',
          value: cleanVenueDetails(venueData.details).leads.map((l) => l.name).join(', ') || 'None',
        },
      ],
      warning: venueData.details.address.trim() ? undefined : "No address: the map and weather can't start at the venue.",
    },
    {
      id: 'map',
      label: 'Map',
      fields: [
        {
          label: 'Floors',
          value: `${venueData.layers.length} floor${venueData.layers.length === 1 ? '' : 's'}${floorsWithMap > 0 ? ` · ${floorsWithMap} with a map` : ''}`,
        },
      ],
    },
    {
      id: 'locations',
      label: 'Locations',
      fields: [
        { label: 'Locations', value: `${allPosts.length} location${allPosts.length === 1 ? '' : 's'}` },
        { label: 'Standard posts', value: String(allPosts.filter((p) => isStandardPost(p.post)).length) },
      ],
    },
    {
      id: 'equipment',
      label: 'Equipment',
      fields: [{ label: 'Equipment', value: `${venueData.equipment.length} item${venueData.equipment.length === 1 ? '' : 's'}` }],
    },
    {
      id: 'vehicles',
      label: 'Vehicles',
      fields: [{ label: 'Vehicles', value: venueData.vehiclesEnabled ? `${venueData.vehicles.length} vehicle${venueData.vehicles.length === 1 ? '' : 's'}` : 'Off' }],
    },
    ...PACK_STEPS.filter((st) => st.review).map((st) => ({ id: st.id, label: st.label, fields: st.review!(packVenue) })),
  ];
  const reviewStep = (
    <div className="h-full overflow-y-auto space-y-4">
      <h2 className="text-surface-light font-semibold text-xl mb-1">Review</h2>
      <OfflineMapsRow
        enabled={venueData.offlineMaps}
        onChange={(offlineMaps) => setVenueData((prev) => ({ ...prev, offlineMaps }))}
        layers={layersForMapDisplay}
        name={venueData.name.trim()}
      />
      <ReviewColumns columns={reviewColumns} onEdit={setCurrentStepId} />
    </div>
  );

  const hasName = !!venueData.name.trim();
  const packStepEntries: WizardStep[] = PACK_STEPS.map(({ id, label, Step }) => ({
    id,
    label,
    component: (
      <div className="h-full overflow-y-auto">
        <div className="w-full py-2 pr-2">
          <Step venue={packVenue} setVenue={setPackVenue} layers={venueData.layers} />
        </div>
      </div>
    ),
    isComplete: hasName,
  }));
  const steps: WizardStep[] = [
    { id: 'basics', label: 'Venue Configuration', component: basicsStep, isComplete: hasName, needsAction: !hasName },
    { id: 'map', label: 'Map', component: mapFloorsStep, isComplete: hasName },
    ...(hasMapImage ? [{
      id: 'align',
      label: 'Map alignment',
      showsTitle: true,
      component: userId ? (
        <MapAlignmentStep
          uid={userId}
          layers={layersForMapDisplay}
          startQuery={venueData.details.address || undefined}
          startAt={addressPlace ?? undefined}
          onAlignmentChange={(layerId, alignment) =>
            setVenueData((prev) => ({
              ...prev,
              layers: prev.layers.map((l) => {
                if (l.id !== layerId) return l;
                const rest = { ...l };
                delete rest.takAlignment;
                if (alignment) return { ...rest, alignment };
                delete rest.alignment;
                return rest;
              }),
            }))
          }
        />
      ) : null,
      isComplete: hasName,
    }] : []),
    { id: 'locations', label: 'Locations', showsTitle: true, component: locationsStep, isComplete: hasName },
    { id: 'equipment', label: 'Equipment', showsTitle: true, component: equipmentStep, isComplete: hasName },
    { id: 'vehicles', label: 'Vehicles', showsTitle: true, component: vehiclesStep, isComplete: hasName },
    ...packStepEntries,
    { id: 'review', label: 'Review', showsTitle: true, component: reviewStep, isComplete: hasName },
  ];

  const stepIdx = STEP_ORDER.indexOf(currentStepId);
  const isFirstStep = stepIdx <= 0;
  const isLastStep = stepIdx === STEP_ORDER.length - 1;
  const goNext = () => {
    if (stepIdx >= 0 && stepIdx < STEP_ORDER.length - 1) setCurrentStepId(STEP_ORDER[stepIdx + 1]);
  };
  const goBack = () => {
    if (stepIdx > 0) setCurrentStepId(STEP_ORDER[stepIdx - 1]);
  };

  // Bottom-left slot: Cancel only ever shows on the first step; every other
  // step gets Back in that same corner instead.
  const leftFooterButton = isFirstStep ? (
    <NavButton onPress={() => router.push('/venues/selection')}>Cancel</NavButton>
  ) : (
    <NavButton kind="back" onPress={goBack}>
      Back
    </NavButton>
  );

  // Bottom-right slot: Continue on every step but the last, where it
  // becomes the save actions instead. A venue being edited can be saved from any step.
  const rightFooterButtons = !isLastStep ? (
    <div className="flex gap-2">
      {venueId && (
        <Button onPress={() => handleSubmit()} isLoading={isUploading} isDisabled={!hasName} variant="bordered" size="md" className="px-6">
          Update Venue
        </Button>
      )}
      <NavButton kind="next" onPress={goNext} isDisabled={currentStepId === 'basics' && !hasName}>
        Continue
      </NavButton>
    </div>
  ) : (
    <div className="flex gap-2">
      <Button
        onPress={() => handleSubmit(undefined, { createEvent: true })}
        isLoading={isUploading}
        isDisabled={!hasName}
        variant="bordered"
        size="md"
        className="px-6"
      >
        Save & Start Event
      </Button>
      <Button
        onPress={() => handleSubmit()}
        isLoading={isUploading}
        isDisabled={!hasName}
        size="md"
        className="px-6 bg-accent hover:bg-accent/90 text-accent-foreground"
      >
        {isUploading ? (venueId ? 'Updating...' : 'Creating...') : (venueId ? 'Update Venue' : 'Create Venue')}
      </Button>
    </div>
  );

  const leftPanelContent = (
    <div className="flex flex-col h-full relative overflow-hidden">
      <div className={`flex-1 flex flex-col overflow-hidden pt-2 pb-1 pl-6 ${showMapColumn ? 'pr-3' : 'pr-6'}`}>
        <WizardShell
          steps={steps}
          currentStepId={currentStepId}
          onStepChange={setCurrentStepId}
          hideProgress
          className="flex-1 min-h-0"
        />
      </div>

      {showMapColumn ? (
        <div className="flex pl-6 pr-3 py-2.5 flex-shrink-0">{leftFooterButton}</div>
      ) : (
        <div className="flex items-center justify-between px-6 py-2.5 flex-shrink-0">
          <div>{leftFooterButton}</div>
          <div>{rightFooterButtons}</div>
        </div>
      )}
    </div>
  );

  const rightPanel = (
    <div className="flex flex-col h-full relative pl-3 pr-6 pt-4 pb-2.5 overflow-hidden">
      <div className="flex-1 min-h-0">{rightPanelContent}</div>
      <div className="flex justify-end pt-2.5 flex-shrink-0">{rightFooterButtons}</div>
    </div>
  );

  if (isPhone) return <SetupOnComputer kind="venue" />;

  return (
    <main className="relative bg-surface-deepest text-surface-light h-[calc(100dvh-3.5rem)] flex flex-col overflow-hidden">
      <h1 className="sr-only">Venue setup</h1>
      {/* Hidden file input */}
      <input aria-label="Map image"
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        data-testid="map-file-input"
        onChange={(e) => {
          const file = e.target.files?.[0] ?? null;
          // An image takes the place of an area drawn on the real map.
          if (file && venueData.layers[currentLayer]?.area) setCurrentArea(null);
          setMapFile(file);
          setPendingLayer(currentLayer);
        }}
      />

      <div className="relative z-10 max-w-[1360px] mx-auto h-full overflow-hidden flex flex-col w-full">
        <div className="px-6 pt-4 flex-shrink-0">
          <StepProgress steps={steps} currentStepId={currentStepId} onStepChange={setCurrentStepId} done={stepsDone} />
        </div>
        <div className="flex-1 min-h-0 overflow-hidden">
          <div className="flex h-full overflow-hidden">
            {showMapColumn ? (
              <>
                <div className="w-1/3 h-full flex-shrink-0 overflow-hidden">{leftPanelContent}</div>
                <div className="w-2/3 h-full flex-shrink-0 overflow-hidden">{rightPanel}</div>
              </>
            ) : (
              <div className="w-full h-full overflow-hidden">{leftPanelContent}</div>
            )}
          </div>
        </div>
      </div>

      <NewLayerModal
        isOpen={isNewLayerModalOpen}
        onClose={() => setIsNewLayerModalOpen(false)}
        onSubmit={handleAddLayer}
      />

      <GeoJsonImportModal
        isOpen={isGeoJsonImportModalOpen}
        onClose={() => setIsGeoJsonImportModalOpen(false)}
        onSubmit={handleImportGeoJsonLayer}
      />

      <LocationEditModal
        isOpen={isLocationEditModalOpen}
        onClose={() => setIsLocationEditModalOpen(false)}
        onSubmit={handleEditLocation}
        initialName={
          editingLocation
            ? (() => {
                const p = venueData.layers[editingLocation.layerIdx].posts[editingLocation.postIdx];
                return typeof p === 'string' ? p : (p && 'name' in p ? p.name : '');
              })()
            : ''
        }
        initialLayerIdx={editingLocation?.layerIdx || 0}
        initialIsClinic={
          editingLocation
            ? (() => {
                const p = venueData.layers[editingLocation.layerIdx].posts[editingLocation.postIdx];
                return typeof p === 'string' ? false : !!p?.isClinic;
              })()
            : false
        }
        layers={venueData.layers}
      />

      <ZoneEditModal
        isOpen={isZoneEditModalOpen}
        onClose={() => setIsZoneEditModalOpen(false)}
        onSubmit={handleEditZone}
        initialName={
          editingZone ? venueData.layers[editingZone.layerIdx]?.zones?.[editingZone.zoneIdx]?.name ?? '' : ''
        }
        initialColor={
          editingZone ? venueData.layers[editingZone.layerIdx]?.zones?.[editingZone.zoneIdx]?.color ?? '' : ''
        }
        initialIsDispatchZone={
          editingZone ? !!venueData.layers[editingZone.layerIdx]?.zones?.[editingZone.zoneIdx]?.isDispatchZone : false
        }
      />
    </main>
  );
}
