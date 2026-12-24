'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Autocomplete, AutocompleteItem, Button } from '@heroui/react';
import { Plus, Search } from '@/components/ui/icons';
import { EventPostNames, HiddenPlaces, LocateArrow } from '@/components/geo/mapSymbol';
import LayerStepButton from '@/components/ui/layer-step-button';
import { describePoint } from '@/lib/geo/describePoint';
import type { Layer, Staff, Supervisor, Equipment, Call, Clinic, Vehicle } from '@/app/types';
import { useZoomPan } from '@/hooks/useZoomPan';
import { MAP_CHECKER_BG } from '@/lib/mapStyles';
import { staticSelectorButtonProps } from '@/lib/heroStatic';
import MapZoomControls from '@/components/ui/map-zoom-controls';
import { VenueMapWithPosts, type MapOverlay } from '@/components/modals/event/venuemapmodal';
import dynamic from 'next/dynamic';
import { isGeoLayer } from '@/lib/geo/layers';
import { isPlacedPost, postLatLng } from '@/lib/geo/positions';
import { layerAlignment } from '@/lib/geo/layers';
import { latLonToPercent } from '@/lib/geo/affine';
import type { UnitPosition } from '@/lib/unitTracking';
import { equipmentHolderUnit } from '@/lib/equipmentPlacement';
import { PREF, usePref } from '@/lib/geo/prefs';
import { cleanHidden, hiddenPlaces, setLayerShown, setPlaceShown, type HiddenLayer, type MapLayerKind } from '@/lib/mapLayers';
import { placeGroupOf, placeGroupsIn } from '@/lib/placeKind';
import MapLayersMenu from './maplayersmenu';
import { withCallPins } from '@/lib/callMap';
import { throughVehicle } from '@/lib/vehicles';

const NO_VEHICLES: Vehicle[] = [];

// The live map for geo layers (P8, D64), loaded only when a venue has one.
const GeoVenueMap = dynamic(() => import('./GeoVenueMap'), { ssr: false });
const GeoLayerMapControls = dynamic(() => import('@/components/geo/GeoLayerMap').then((m) => m.GeoLayerMapControls), { ssr: false });

/** A request to jump to and highlight a specific team on the map. requestId
 *  must change (e.g. Date.now()) each time, including re-clicking the same
 *  team, since this tab may already be mounted and showing — a plain prop
 *  read on mount wouldn't re-fire in that case. */
export interface TeamFocusRequest {
  teamName: string;
  requestId: number;
}

/** Same as TeamFocusRequest, for a supervisor card's "view on map" button. */
export interface SupervisorFocusRequest {
  supervisorName: string;
  requestId: number;
}

/** Same as TeamFocusRequest, for an equipment card's "view on map" button — matched by name, the same identity equipment cards use elsewhere. */
export interface EquipmentFocusRequest {
  equipmentName: string;
  requestId: number;
}

interface VenueMapTabProps {
  layers: Layer[];
  staff: Staff[];
  supervisor?: Supervisor[];
  equipment: Equipment[];
  teamTimers: { [team: string]: number };
  calls: Call[];
  clinics: Clinic[];
  /** Clicking a post pin shows a small "Add Call" button under it prefilled with that location. */
  onAddCallAtPost?: (postName: string) => void;
  /** Clicking a team marker shows a small "Add Call" button under it prefilled with that team assigned. */
  onAddCallForTeam?: (teamName: string) => void;
  /** The top bar's Add Call on a map without coordinates: opens the form. */
  onAddCall?: () => void;
  /** The top bar's Add Call: a spot clicked on the map, and words for it ("80 m from Gate A"). */
  onAddCallAtPoint?: (point: { lat: number; lng: number }, label: string) => void;
  /** Show posts in team and supervisor cards. Off when the event has no posting schedule. */
  showPosts?: boolean;
  /** The event's posts: its other locations are drawn small. Left out, every location gets a pin. */
  postNames?: ReadonlySet<string>;
  focusTeamRequest?: TeamFocusRequest | null;
  focusSupervisorRequest?: SupervisorFocusRequest | null;
  focusEquipmentRequest?: EquipmentFocusRequest | null;
  /** Called once a focus request above has been consumed (layer jumped, zoom
   *  reset, highlight started) so the parent can clear it. Without this, the
   *  request stays set after being handled, and since this tab unmounts
   *  whenever the user leaves the Map tab, simply navigating back to it
   *  remounts the component, re-runs the focus effect against the same
   *  stale request, and replays the highlight animation unprompted. */
  onTeamFocusHandled?: () => void;
  onSupervisorFocusHandled?: () => void;
  onEquipmentFocusHandled?: () => void;
  /** Optional add-on layer passed through to the map (see MapOverlay). */
  overlay?: MapOverlay;
  /** Clicking a call in a call marker's list (#94) opens it on the Calls tab. */
  onOpenCall?: (callId: string) => void;
  /** Clicking a piece of equipment shows it in the Equipment list. */
  onOpenEquipment?: (equipmentName: string) => void;
  /** The event's vehicles, while vehicles are on (src/lib/vehicles.ts). */
  vehicles?: Vehicle[];
  /** The venue's name as set in venue setup: the map's title in place of a generic one. */
  venueName?: string;
}

/** A layer's title: its own name, or the venue's for an unnamed layer or a map drawn as an area. */
const layerTitle = (name: string | undefined, venueName: string | undefined) =>
  !name?.trim() || name === 'Custom Map Area' ? venueName?.trim() || 'Venue Map' : name;


interface SearchItem {
  key: string;
  label: string;
  layerIdx: number;
  postName: string;
}

// The dispatch board's own venue map — the Map tab beside Calls/Clinic,
// occupying the whole panel below the tab strip. Replaces the old
// click-to-open VenueMapModal so the map, layer navigation, and location
// search are always one click away instead of a full-screen overlay.
export default function VenueMapTab({
  layers,
  staff,
  supervisor = [],
  equipment,
  teamTimers,
  calls,
  clinics,
  onAddCallAtPost,
  onAddCallForTeam,
  onAddCall,
  onAddCallAtPoint,
  showPosts = true,
  postNames,
  focusTeamRequest,
  focusSupervisorRequest,
  focusEquipmentRequest,
  onTeamFocusHandled,
  onSupervisorFocusHandled,
  onEquipmentFocusHandled,
  overlay: baseOverlay,
  onOpenCall,
  onOpenEquipment,
  vehicles = NO_VEHICLES,
  venueName,
}: VenueMapTabProps) {
  // Units on a call with a dropped pin are drawn at the pin (#94): the map's own copy of the unit positions,
  // never the tracking the rest of the board reads (a pin doesn't make a unit "connected").
  const overlay = useMemo<MapOverlay | undefined>(() => {
    const unitTracking = withCallPins(baseOverlay?.unitTracking, calls);
    return unitTracking === baseOverlay?.unitTracking ? baseOverlay : { ...baseOverlay, unitTracking };
  }, [baseOverlay, calls]);
  const [currentLayer, setCurrentLayer] = useState(0);
  // Add Call from the map: click a spot, and the call opens with a pin there and a name for it.
  const [pickingCall, setPickingCall] = useState(false);
  useEffect(() => {
    if (!pickingCall) return;
    const cancel = (e: KeyboardEvent) => e.key === 'Escape' && setPickingCall(false);
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [pickingCall]);
  const [searchInput, setSearchInput] = useState('');
  const [selectedPostName, setSelectedPostName] = useState<string | null>(null);
  const [selectedTeamName, setSelectedTeamName] = useState<string | null>(null);
  const [selectedSupervisorName, setSelectedSupervisorName] = useState<string | null>(null);
  const [selectedEquipmentName, setSelectedEquipmentName] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  // Where the live map should fly for a search result or a "view on map" request (geo layers).
  const [geoFocus, setGeoFocus] = useState<{ key: number; lat: number; lng: number } | null>(null);

  const {
    scale,
    position,
    isPanning,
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
  } = useZoomPan({ minScale: 0.5, maxScale: 3 });

  // Clamp in case the venue's layer count shrank out from under an already-selected index.
  const safeCurrentLayer = Math.min(currentLayer, Math.max(0, layers.length - 1));
  const currentLayerData = layers[safeCurrentLayer];

  // What this viewer has hidden with the Layers menu (#136), kept in this browser.
  const [storedHidden, setStoredHidden] = usePref<HiddenLayer[]>(PREF.dispatchMapHidden, []);
  const hidden = cleanHidden(storedHidden);
  const placesOff = hiddenPlaces(hidden);
  const places = placeGroupsIn(layers.flatMap((l) => l.posts || []), postNames ?? null);
  const isHidden = (kind: MapLayerKind) => hidden.includes(kind);
  /** "View on map" for something whose layer is hidden turns that layer back on. */
  const reveal = (kind: MapLayerKind) => {
    if (isHidden(kind)) setStoredHidden(setLayerShown(hidden, kind, true));
  };
  const hideZones = isHidden('zones');
  const shownLayers = useMemo(() => (hideZones ? layers.map((l) => ({ ...l, zones: [] })) : layers), [layers, hideZones]);
  const shownStaff = isHidden('teams') ? [] : staff;
  const shownSupervisor = isHidden('supervisors') ? [] : supervisor;
  const shownEquipment = isHidden('equipment') ? [] : equipment;

  // The attention arrow on a search result fades on its own rather than
  // sticking around until something else clears it.
  useEffect(() => {
    if (!selectedPostName) return;
    const timeout = setTimeout(() => setSelectedPostName(null), 4000);
    return () => clearTimeout(timeout);
  }, [selectedPostName]);

  useEffect(() => {
    if (!selectedTeamName) return;
    const timeout = setTimeout(() => setSelectedTeamName(null), 4000);
    return () => clearTimeout(timeout);
  }, [selectedTeamName]);

  useEffect(() => {
    if (!selectedSupervisorName) return;
    const timeout = setTimeout(() => setSelectedSupervisorName(null), 4000);
    return () => clearTimeout(timeout);
  }, [selectedSupervisorName]);

  useEffect(() => {
    if (!selectedEquipmentName) return;
    const timeout = setTimeout(() => setSelectedEquipmentName(null), 4000);
    return () => clearTimeout(timeout);
  }, [selectedEquipmentName]);

  // A team card's "view on map" button. requestId (not just the team name)
  // is the dependency so re-clicking the same team while this tab is
  // already open still re-triggers the jump/highlight.
  useEffect(() => {
    if (!focusTeamRequest) return;
    const team = staff.find((s) => s.team === focusTeamRequest.teamName);
    reveal('teams');
    focusUnit(focusTeamRequest.teamName, team?.location);
    setSelectedTeamName(focusTeamRequest.teamName);
    resetZoom();
    onTeamFocusHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTeamRequest?.requestId]);

  // Same as the team focus effect above, for a supervisor card's "view on map" button.
  useEffect(() => {
    if (!focusSupervisorRequest) return;
    const sup = supervisor.find((s) => s.team === focusSupervisorRequest.supervisorName);
    reveal('supervisors');
    focusUnit(focusSupervisorRequest.supervisorName, sup?.location);
    setSelectedSupervisorName(focusSupervisorRequest.supervisorName);
    resetZoom();
    onSupervisorFocusHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusSupervisorRequest?.requestId]);

  // Same as the team focus effect above, for an equipment card's "view on map" button.
  useEffect(() => {
    if (!focusEquipmentRequest) return;
    const found = equipment.find((e) => e.name === focusEquipmentRequest.equipmentName);
    // On a vehicle, it is wherever the vehicle is.
    const equip = found && throughVehicle(found, vehicles);
    reveal('equipment');
    // Its own tracker, else wherever the unit holding it is, else the post it is at.
    const tag = equip && overlay?.unitTracking?.equipmentPositions?.[equip.name];
    const holder = equip && equipmentHolderUnit(equip, [...staff, ...supervisor]);
    if (tag) {
      focusPosition(tag);
    } else if (holder) {
      focusUnit(holder.team, holder.location);
    } else if (equip?.location) {
      focusLocation(equip.location);
    }
    setSelectedEquipmentName(focusEquipmentRequest.equipmentName);
    resetZoom();
    onEquipmentFocusHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusEquipmentRequest?.requestId]);

  /** Switches to the layer holding a placed post and, on a live map, flies to it. */
  /** A team or supervisor: its live position when it has one (D66), else the post its Location names. */
  function focusUnit(name: string, location: string | undefined) {
    const p = overlay?.unitTracking?.positions[name];
    if (p) focusPosition(p);
    else if (location) focusLocation(location);
  }

  /** Shows a live position: the current layer if it can, else a live-map layer, else an image layer covering it. */
  function focusPosition(p: UnitPosition) {
    const tracking = overlay?.unitTracking;
    const onImage = (layer: Layer) => {
      const a = tracking?.alignments[layer.id] ?? layerAlignment(layer);
      if (!a) return false;
      const { x, y } = latLonToPercent(a, { lat: p.lat, lon: p.lon });
      return x >= 0 && x <= 100 && y >= 0 && y <= 100;
    };
    const shows = (layer: Layer) => isGeoLayer(layer) || onImage(layer);
    const current = layers[safeCurrentLayer];
    let idx = current && shows(current) ? safeCurrentLayer : layers.findIndex(isGeoLayer);
    if (idx < 0) idx = layers.findIndex(onImage);
    if (idx < 0) return;
    setCurrentLayer(idx);
    setGeoFocus(isGeoLayer(layers[idx]) ? { key: Date.now(), lat: p.lat, lng: p.lon } : null);
  }

  function focusLocation(postName: string) {
    const layerIdx = layers.findIndex((layer) => (layer.posts || []).some((post) => isPlacedPost(post, layer) && post.name === postName));
    if (layerIdx < 0) return;
    setCurrentLayer(layerIdx);
    const layer = layers[layerIdx]!;
    const post = layer.posts.find((p) => typeof p !== 'string' && p.name === postName);
    const at = post && isGeoLayer(layer) ? postLatLng(post, layer) : null;
    setGeoFocus(at ? { key: Date.now(), ...at } : null);
  }

  const searchItems = useMemo(() => {
    const items: SearchItem[] = [];
    layers.forEach((layer, layerIdx) => {
      (layer.posts || []).forEach((post) => {
        if (!isPlacedPost(post, layer)) return;
        items.push({
          key: `${layerIdx}::${post.name}`,
          label: layers.length > 1 ? `${post.name} (${layer.name})` : post.name,
          layerIdx,
          postName: post.name,
        });
      });
    });
    return items;
  }, [layers]);

  const goToLayer = (idx: number) => {
    setCurrentLayer(idx);
    setPickingCall(false);
    setSelectedPostName(null);
    setGeoFocus(null);
    resetZoom();
  };

  const handleSelectLocation = (key: React.Key | null) => {
    if (!key) return;
    const item = searchItems.find((i) => i.key === key);
    if (!item) return;
    const post = layers[item.layerIdx]?.posts.find((p) => typeof p !== 'string' && p.name === item.postName);
    const group = placeGroupOf(typeof post === 'object' ? post : { name: item.postName }, postNames ?? null);
    if (placesOff.has(group)) setStoredHidden(setPlaceShown(hidden, group, true, places));
    focusLocation(item.postName);
    setSelectedPostName(item.postName);
    resetZoom();
    setSearchInput('');
  };

  return (
    <EventPostNames.Provider value={postNames ?? null}>
    <HiddenPlaces.Provider value={placesOff}>
    <LocateArrow.Provider value={true}>
    <div className="flex h-full flex-col gap-2" data-testid="venue-map-tab">
      <div className="flex shrink-0 items-center gap-2">
        {layers.length > 1 ? (
          <div className="flex shrink-0 items-center gap-1">
            <LayerStepButton to="previous" onPress={() => goToLayer(safeCurrentLayer - 1)} isDisabled={safeCurrentLayer <= 0} />
            <span className="min-w-[110px] truncate text-center text-sm font-medium text-surface-light">
              {layerTitle(currentLayerData?.name, venueName)}
            </span>
            <LayerStepButton to="next" onPress={() => goToLayer(safeCurrentLayer + 1)} isDisabled={safeCurrentLayer >= layers.length - 1} />
          </div>
        ) : (
          <span className="shrink-0 text-sm font-medium text-surface-light">
            {venueName?.trim() || layerTitle(currentLayerData?.name, venueName)}
          </span>
        )}

        <div className="ml-auto flex min-w-0 items-center gap-2">
          {currentLayerData && isGeoLayer(currentLayerData) ? (
            // On a phone the map type sits on the map, beside the layers menu and +/- (below).
            <div className="hidden md:block">
              <GeoLayerMapControls layer={currentLayerData} />
            </div>
          ) : (
            overlay?.toolbar?.({ layer: currentLayerData, layerIndex: safeCurrentLayer })
          )}
        </div>

        {(onAddCall || onAddCallAtPoint) && (
          <Button
            size="sm"
            radius="full"
            variant={pickingCall ? 'solid' : 'flat'}
            color={pickingCall ? 'primary' : 'default'}
            // At rest, the same box as the map type and the search beside it.
            className={`shrink-0 ${pickingCall ? '' : 'border border-surface-liner bg-surface-deep text-surface-light'}`}
            startContent={<Plus className="h-4 w-4 text-surface-faint" />}
            onPress={() => {
              // On a map with coordinates, pick the spot first; otherwise straight to the form.
              if (onAddCallAtPoint && currentLayerData && isGeoLayer(currentLayerData)) setPickingCall((on) => !on);
              else onAddCall?.();
            }}
            aria-pressed={pickingCall}
            title={pickingCall ? 'Click the map where the call is (Esc to cancel)' : 'Add a call at a spot on the map'}
            data-testid="map-add-call"
          >
            {pickingCall ? 'Cancel' : 'Add Call'}
          </Button>
        )}

        <div className="w-full max-w-xs">
          <Autocomplete
            clearButtonProps={{ 'aria-label': 'Clear' }}
            aria-label="Search locations"
            placeholder="Find a location..."
            size="sm"
            startContent={<Search className="h-4 w-4 text-surface-faint" />}
            inputValue={searchInput}
            onInputChange={setSearchInput}
            onSelectionChange={handleSelectLocation}
            classNames={{
              base: 'min-w-0 data-[focus-visible=true]:outline-none data-[focus=true]:outline-none',
              // See teamcard.tsx's Location Autocomplete for why: HeroUI's
              // clear (x) button reserves real flex width next to the input
              // even while invisible pre-hover, cutting text off well short
              // of the dropdown chevron. Overlaying it instead frees that
              // space for text.
              clearButton: 'absolute end-6 top-1/2 -translate-y-1/2',
            }}
            selectorButtonProps={staticSelectorButtonProps}
            inputProps={{
              classNames: {
                inputWrapper:
                  'bg-surface-deep text-surface-light border border-surface-liner rounded-full group-data-[focus-visible=true]:ring-0 group-data-[focus-visible=true]:ring-offset-0 data-[focus-visible=true]:ring-0 data-[focus-visible=true]:ring-offset-0 focus-within:ring-0 focus:ring-0',
                input: 'bg-surface-deep text-surface-light outline-none focus:outline-none data-[focus=true]:outline-none pe-0 !pe-0 data-[has-end-content=true]:pe-0 group-data-[has-end-content=true]:pe-0',
              },
            }}
          >
            {searchItems.map((item) => (
              <AutocompleteItem key={item.key}>{item.label}</AutocompleteItem>
            ))}
          </Autocomplete>
        </div>
      </div>

      {currentLayerData && isGeoLayer(currentLayerData) ? (
        <div className="relative min-h-0 flex-1 overflow-hidden" data-map-surface>
          <GeoVenueMap
            className="absolute inset-0"
            layer={shownLayers[safeCurrentLayer]!}
            layerIndex={safeCurrentLayer}
            staff={shownStaff}
            supervisor={shownSupervisor}
            equipment={shownEquipment}
            teamTimers={teamTimers}
            calls={calls}
            clinics={clinics}
            selectedPostName={selectedPostName}
            selectedTeamName={selectedTeamName}
            selectedSupervisorName={selectedSupervisorName}
            selectedEquipmentName={selectedEquipmentName}
            onAddCallAtPost={onAddCallAtPost}
            onAddCallForTeam={onAddCallForTeam}
            showPosts={showPosts}
            showPostPins={!isHidden('posts')}
            showCalls={isHidden('calls') ? false : 'open'}
            onOpenCall={onOpenCall}
            onOpenEquipment={onOpenEquipment}
            vehicles={vehicles}
            focus={geoFocus}
            overlay={overlay}
            onMapClick={
              pickingCall && onAddCallAtPoint
                ? (p) => {
                    setPickingCall(false);
                    onAddCallAtPoint(p, describePoint({ lat: p.lat, lon: p.lng }, layers));
                  }
                : undefined
            }
          />
          {pickingCall && (
            <div className="pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full bg-surface-deepest/90 px-3 py-1 text-sm text-surface-light shadow-medium" data-testid="map-add-call-hint">
              Click the map where the call is
            </div>
          )}
          {/* Beside MapLibre's own +/- (10px margin, 29px wide); on a phone the map type too. */}
          <div className="absolute right-[45px] top-[10px] z-10 flex items-start gap-2">
            <div className="md:hidden">
              <GeoLayerMapControls layer={currentLayerData} variant="map" />
            </div>
            <MapLayersMenu hidden={hidden} onChange={setStoredHidden} places={places} variant="maplibre" />
          </div>
        </div>
      ) : (
      <div className="relative min-h-0 flex-1 overflow-hidden" style={MAP_CHECKER_BG} data-map-surface>
        <VenueMapWithPosts
          layers={shownLayers}
          currentLayer={safeCurrentLayer}
          staff={shownStaff}
          supervisor={shownSupervisor}
          equipment={shownEquipment}
          teamTimers={teamTimers}
          calls={calls}
          clinics={clinics}
          scale={scale}
          position={position}
          isPanning={isPanning}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onWheel={handleWheel}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          imgRef={imgRef}
          imageRadiusClassName="rounded-lg"
          selectedPostName={selectedPostName}
          selectedTeamName={selectedTeamName}
          selectedSupervisorName={selectedSupervisorName}
          selectedEquipmentName={selectedEquipmentName}
          onAddCallAtPost={onAddCallAtPost}
          onAddCallForTeam={onAddCallForTeam}
          showPosts={showPosts}
          showPostPins={!isHidden('posts')}
          showCalls={isHidden('calls') ? false : 'open'}
          onOpenCall={onOpenCall}
          onOpenEquipment={onOpenEquipment}
          vehicles={vehicles}
          overlay={overlay}
        />
        <MapZoomControls onZoomIn={() => zoomIn(0.25)} onZoomOut={() => zoomOut(0.25)} onReset={resetZoom}>
          <MapLayersMenu hidden={hidden} onChange={setStoredHidden} places={places} />
        </MapZoomControls>
      </div>
      )}
    </div>
    </LocateArrow.Provider>
    </HiddenPlaces.Provider>
    </EventPostNames.Provider>
  );
}
