'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button, Card, Input, Select, SelectItem, Tooltip } from '@heroui/react';
import { Time } from '@internationalized/date';
import { CircleHelp, Pencil, Trash2 } from '@/components/ui/icons';
import PlaceOnMapButton from '@/components/venue-management/PlaceOnMapButton';
import { equipmentHolderUnit, setupEquipmentHolder } from '@/lib/equipmentCustody';
import EquipmentTeamSelect from '@/components/event-create/EquipmentTeamSelect';
import type { Equipment, Event, EventEquipment, Post, Staff, Supervisor, Venue, Zone } from '@/app/types';
import LoadingScreen from '@/components/ui/loading-screen';
import TutorialTip from '@/components/ui/TutorialTip';
import { useScheduleGeneration } from '@/hooks/useScheduleGeneration';
import { scheduleTimesToWindow, formatTimeValue, parseTimeValue } from '@/lib/scheduleUtils';
import { todayCalendarDay } from '@/lib/eventDate';
import { syncClinicsFromVenue } from '@/lib/clinics';
import { hasDuplicateZoneName, syncDispatchZonesFromVenue } from '@/lib/zones';
import { liteVenueLayers } from '@/lib/liteEventAdapters';
import { postAt, type LatLng } from '@/lib/geo/positions';
import { geoEquipmentPins } from '@/components/dispatch/geoPins';
import { stripUndefined } from '@/lib/utils';
import MetadataSection from '@/components/event-create/MetadataSection';
import TeamStaffingSection from '@/components/event-create/TeamStaffingSection';
import SupervisorStaffingSection from '@/components/event-create/SupervisorStaffingSection';
import PostingScheduleSection from '@/components/event-create/PostingScheduleSection';
import { PostsSelectionSection } from '@/components/event-create/PostsEquipmentSection';
import { WizardShell, StepProgress, ReviewColumns, NavButton, type WizardStep, type ReviewColumn } from '@/components/wizard';
import { countLabel, eventConfigReviewFields, staffReviewFields, postScheduleReviewValue, getStepNavigation, primaryStepLabel } from '@/components/wizard/eventReview';
import AddTeamModal, { TeamDraft } from '@/components/modals/event/addteammodal';
import AddSupervisorModal from '@/components/modals/event/addsupervisormodal';
import BulkImportModal from '@/components/modals/event/bulkimportmodal';
import {
  createDefaultLiteEventDraft,
  generateLiteEventId,
  getLiteEvent,
  type LiteEventDraft,
  saveLiteEvent,
} from '@/lib/liteEventStore';
import { newSupervisor, newTeam, teamDraftFromStaff, teamMemberStrings } from '@/lib/teamDraft';
import { randomId } from '@/lib/utils';
import { EVENT_INPUT_CLASSNAMES, EVENT_SELECT_CLASSNAMES } from '@/components/event-create/fieldClassNames';
import { LiteStorageNotice } from '@/components/lite/litestoredevents';

// The live map (Map step and map-based Locations step), loaded on demand like
// venue setup's: the same AreaEditor and map controls, without image layers or TAK.
const AreaEditor = dynamic(() => import('@/components/geo/AreaEditor'), { ssr: false });
const GeoLocationsEditor = dynamic(() => import('@/components/geo/GeoLocationsEditor'), { ssr: false });
const GeoLayerMap = dynamic(() => import('@/components/geo/GeoLayerMap'), { ssr: false });

const LICENSES = ['CPR', 'EMT-B', 'EMT-A', 'EMT-P', 'RN', 'MD/DO'];

const getPostName = (post: Post): string => (typeof post === 'string' ? post : post.name);

// Lite equipment exists only for its event: every item is event equipment,
// keeping its default location (and any other event fields) by id.
const withEventEquipment = (equipment: Equipment[], eventEquipment: EventEquipment[]): EventEquipment[] =>
  equipment.map((item) => {
    const prev = eventEquipment.find((e) => e.id === item.id);
    return { ...prev, ...item, defaultLocation: prev?.defaultLocation };
  });

const setPostName = (post: Post, name: string): Post =>
  typeof post === 'string' ? { name, x: null, y: null } : { ...post, name };

// The shape the shared event-create step components (also used by cloud
// event creation) expect. Lite events don't have a pre-existing Venue
// (no id/userId, no map image, no layers) — this adapter fabricates the minimal
// Venue wrapper those components need around the same posts/equipment
// arrays a LiteEventDraft already carries, so they can be reused unmodified.
type SectionEventData = Partial<Event> & { venue: Venue; eventEquipment: EventEquipment[] };

const toSectionData = (draft: LiteEventDraft): SectionEventData => ({
  ...draft,
  venue: {
    id: draft.id,
    userId: '',
    name: draft.venue.name,
    posts: draft.venue.posts,
    equipment: draft.venue.equipment,
  },
});

const fromSectionData = (current: LiteEventDraft, next: SectionEventData): LiteEventDraft => ({
  ...current,
  name: next.name ?? current.name,
  date: next.date ?? current.date,
  surgeLimitPercent: next.surgeLimitPercent,
  pendingTransportSurgeThreshold: next.pendingTransportSurgeThreshold,
  unassignedCallSurgeSeconds: next.unassignedCallSurgeSeconds,
  eventEquipment: next.eventEquipment,
  eventPosts: next.eventPosts ?? current.eventPosts,
  venue: {
    ...current.venue,
    name: next.venue.name,
    posts: next.venue.posts ?? [],
    equipment: next.venue.equipment,
  },
});

function LiteCreateContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedEventId = searchParams.get('eventId');

  const [loading, setLoading] = useState(true);
  const [eventDraft, setEventDraft] = useState<LiteEventDraft | null>(null);

  const [currentStepId, setCurrentStepId] = useState<string>('basics');

  const [isTeamModalOpen, setIsTeamModalOpen] = useState(false);
  const [editingTeamIndex, setEditingTeamIndex] = useState<number | null>(null);
  const [isSupervisorModalOpen, setIsSupervisorModalOpen] = useState(false);
  const [bulkImportMode, setBulkImportMode] = useState<'team' | 'supervisor' | null>(null);
  const [postsEnabled, setPostsEnabled] = useState(true);
  const [lastSelectedPostIndex, setLastSelectedPostIndex] = useState<number | null>(null);

  const [locationInput, setLocationInput] = useState('');
  const [editingLocationIndex, setEditingLocationIndex] = useState<number | null>(null);
  const [locationEditInput, setLocationEditInput] = useState('');
  // The location whose Move button was pressed: the next spot picked on the map is its new one.
  const [movingPost, setMovingPost] = useState<{ idx: number; name: string } | null>(null);
  const [equipmentInput, setEquipmentInput] = useState('');
  const [editingEquipmentIndex, setEditingEquipmentIndex] = useState<number | null>(null);
  const [equipmentEditInput, setEquipmentEditInput] = useState('');

  const {
    scheduleFrom,
    setScheduleFrom,
    scheduleTo,
    setScheduleTo,
    scheduleBy,
    setScheduleBy,
    postingTimes,
  } = useScheduleGeneration({ enabled: postsEnabled });
  const [scheduleChips, setScheduleChips] = useState<{ id: string; time: string; editable: boolean }[]>([]);
  const [editingChipId, setEditingChipId] = useState<string | null>(null);
  const [editingChipValue, setEditingChipValue] = useState('');

  const initializedScheduleRef = useRef<string | null>(null);

  const inputClassNames = EVENT_INPUT_CLASSNAMES;
  const selectClassNames = EVENT_SELECT_CLASSNAMES;

  useEffect(() => {
    let cancelled = false;

    const initialize = async () => {
      const resolvedEventId = requestedEventId?.trim() || generateLiteEventId();

      if (!requestedEventId) {
        router.replace(`/lite/create?eventId=${resolvedEventId}`);
      }

      let existing = await getLiteEvent(resolvedEventId);

      if (!existing) {
        let seededName = '';
        if (typeof window !== 'undefined') {
          const seedRaw = sessionStorage.getItem(`lite_event_${resolvedEventId}`);
          if (seedRaw) {
            try {
              const parsed = JSON.parse(seedRaw) as { name?: string };
              seededName = parsed?.name?.trim() ?? '';
            } catch {
              seededName = '';
            }
          }
        }

        existing = createDefaultLiteEventDraft(resolvedEventId, seededName);
        await saveLiteEvent(existing);
      }

      if (cancelled) return;
      setEventDraft(existing);
      setLoading(false);
    };

    void initialize();

    return () => {
      cancelled = true;
    };
  }, [requestedEventId, router]);

  useEffect(() => {
    if (!eventDraft) return;
    if (initializedScheduleRef.current === eventDraft.id) return;

    const from = parseTimeValue(eventDraft.scheduleConfig.from, new Time(16, 0));
    const to = parseTimeValue(eventDraft.scheduleConfig.to, new Time(23, 59));

    setPostsEnabled(eventDraft.postingScheduleEnabled ?? eventDraft.postingTimes.length > 0);
    setScheduleFrom(from);
    setScheduleTo(to);
    setScheduleBy(eventDraft.scheduleConfig.by || '75');

    if (eventDraft.postingTimes.length > 0) {
      setScheduleChips(eventDraft.postingTimes.map((time) => ({ id: randomId(), time, editable: false })));
    } else {
      setScheduleChips([]);
    }

    initializedScheduleRef.current = eventDraft.id;
  }, [eventDraft, setScheduleBy, setScheduleFrom, setScheduleTo]);

  useEffect(() => {
    if (!eventDraft) return;
    const timeout = window.setTimeout(() => {
      void saveLiteEvent(eventDraft);
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [eventDraft]);

  const updateDraft = (updater: (current: LiteEventDraft) => LiteEventDraft) => {
    setEventDraft((current) => (current ? updater(current) : current));
  };

  // Keep the event's own start/end — used for reporting (the summary page's
  // analytics window) independent of whether auto-posting is enabled — in
  // sync with the Schedule section's From/To fields, mirroring cloud event
  // creation.
  useEffect(() => {
    if (!eventDraft) return;
    const { start, end } = scheduleTimesToWindow(eventDraft.date || todayCalendarDay(), scheduleFrom, scheduleTo);
    updateDraft((current) => ({ ...current, scheduleStart: start, scheduleEnd: end }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scheduleFrom, scheduleTo, eventDraft?.date]);

  const eventDraftId = eventDraft?.id;
  useEffect(() => {
    if (!eventDraftId) return;

    setScheduleChips(postingTimes.map((time) => ({ id: randomId(), time, editable: false })));

    updateDraft((current) => ({
      ...current,
      postingScheduleEnabled: postsEnabled,
      postingTimes,
      scheduleConfig: {
        from: formatTimeValue(scheduleFrom),
        to: formatTimeValue(scheduleTo),
        by: scheduleBy,
      },
    }));
  }, [eventDraftId, postingTimes, postsEnabled, scheduleFrom, scheduleTo, scheduleBy]);

  const updateSectionData = (updater: React.SetStateAction<SectionEventData>) => {
    updateDraft((current) => {
      const currentSection = toSectionData(current);
      const nextSection =
        typeof updater === 'function'
          ? (updater as (prev: SectionEventData) => SectionEventData)(currentSection)
          : updater;
      return fromSectionData(current, nextSection);
    });
  };

  const addLocation = () => {
    const name = locationInput.trim();
    if (!name) return;

    updateDraft((current) => {
      const duplicate = current.venue.posts.some((post) => getPostName(post).toLowerCase() === name.toLowerCase());
      if (duplicate) return current;

      const nextPost: Post = { name, x: null, y: null };
      return { ...current, venue: { ...current.venue, posts: [...current.venue.posts, nextPost] } };
    });

    setLocationInput('');
  };

  const removeLocation = (index: number) => {
    updateDraft((current) => {
      const target = current.venue.posts[index];
      if (!target) return current;

      const removedName = getPostName(target);
      return {
        ...current,
        venue: { ...current.venue, posts: current.venue.posts.filter((_, idx) => idx !== index) },
        eventPosts: current.eventPosts.filter((post) => getPostName(post) !== removedName),
        eventEquipment: current.eventEquipment.map((item) =>
          item.defaultLocation === removedName ? { ...item, defaultLocation: undefined } : item
        ),
      };
    });

    if (editingLocationIndex === index) {
      setEditingLocationIndex(null);
      setLocationEditInput('');
    }
  };

  const startLocationEdit = (index: number) => {
    const post = eventDraft?.venue.posts[index];
    if (!post) return;
    setEditingLocationIndex(index);
    setLocationEditInput(getPostName(post));
  };

  const saveLocationEdit = () => {
    if (editingLocationIndex === null) return;
    const nextName = locationEditInput.trim();
    if (!nextName) return;

    updateDraft((current) => {
      const existingPost = current.venue.posts[editingLocationIndex];
      if (!existingPost) return current;

      const oldName = getPostName(existingPost);
      const duplicate = current.venue.posts.some(
        (post, idx) => idx !== editingLocationIndex && getPostName(post).toLowerCase() === nextName.toLowerCase()
      );
      if (duplicate) return current;

      const nextPosts = [...current.venue.posts];
      nextPosts[editingLocationIndex] = setPostName(existingPost, nextName);

      return {
        ...current,
        venue: { ...current.venue, posts: nextPosts },
        eventPosts: current.eventPosts.map((post) => (getPostName(post) === oldName ? setPostName(post, nextName) : post)),
        eventEquipment: current.eventEquipment.map((item) =>
          item.defaultLocation === oldName ? { ...item, defaultLocation: nextName } : item
        ),
      };
    });

    setEditingLocationIndex(null);
    setLocationEditInput('');
  };

  const cancelLocationEdit = () => {
    setEditingLocationIndex(null);
    setLocationEditInput('');
  };

  const addEquipment = () => {
    const name = equipmentInput.trim();
    if (!name) return;

    updateDraft((current) => {
      const duplicate = current.venue.equipment.some((equipment) => equipment.name.toLowerCase() === name.toLowerCase());
      if (duplicate) return current;

      const equipment: Equipment[] = [...current.venue.equipment, { id: randomId(), name, status: 'Available' }];
      return {
        ...current,
        venue: { ...current.venue, equipment },
        eventEquipment: withEventEquipment(equipment, current.eventEquipment),
      };
    });

    setEquipmentInput('');
  };

  const removeEquipment = (index: number) => {
    updateDraft((current) => {
      const item = current.venue.equipment[index];
      if (!item) return current;

      return {
        ...current,
        venue: { ...current.venue, equipment: current.venue.equipment.filter((_, idx) => idx !== index) },
        eventEquipment: current.eventEquipment.filter((eq) => eq.id !== item.id),
      };
    });

    if (editingEquipmentIndex === index) {
      setEditingEquipmentIndex(null);
      setEquipmentEditInput('');
    }
  };

  const startEquipmentEdit = (index: number) => {
    const item = eventDraft?.venue.equipment[index];
    if (!item) return;
    setEditingEquipmentIndex(index);
    setEquipmentEditInput(item.name);
  };

  const saveEquipmentEdit = () => {
    if (editingEquipmentIndex === null) return;
    const nextName = equipmentEditInput.trim();
    if (!nextName) return;

    updateDraft((current) => {
      const existing = current.venue.equipment[editingEquipmentIndex];
      if (!existing) return current;

      const duplicate = current.venue.equipment.some(
        (equipment, idx) => idx !== editingEquipmentIndex && equipment.name.toLowerCase() === nextName.toLowerCase()
      );
      if (duplicate) return current;

      const nextEquipment = [...current.venue.equipment];
      nextEquipment[editingEquipmentIndex] = { ...existing, name: nextName };

      return {
        ...current,
        venue: { ...current.venue, equipment: nextEquipment },
        eventEquipment: current.eventEquipment.map((equipment) =>
          equipment.id === existing.id ? { ...equipment, name: nextName } : equipment
        ),
      };
    });

    setEditingEquipmentIndex(null);
    setEquipmentEditInput('');
  };

  const cancelEquipmentEdit = () => {
    setEditingEquipmentIndex(null);
    setEquipmentEditInput('');
  };

  // Starts the event with a team holding an item (or back at its default location), as on the board.
  const setEquipmentHolder = (name: string, unit: string) => {
    updateDraft((current) => {
      const eventEquipment = withEventEquipment(current.venue.equipment, current.eventEquipment);
      const ctx = { venue: { equipment: current.venue.equipment } as unknown as Venue, staff: current.staff, supervisor: current.supervisor, clinics: current.clinics, eventEquipment };
      const next = setupEquipmentHolder(ctx, name, unit, Date.now());
      return { ...current, eventEquipment: next.eventEquipment, staff: next.staff, supervisor: next.supervisor };
    });
  };

  const setEquipmentDefaultLocation = (id: string, location: string | undefined) => {
    updateDraft((current) => ({
      ...current,
      eventEquipment: withEventEquipment(current.venue.equipment, current.eventEquipment).map((e) =>
        e.id === id ? { ...e, defaultLocation: location } : e
      ),
    }));
  };

  // Locations and areas placed on the Lite map (GeoLocationsEditor). Same
  // unique-name rule as locations added by name.
  const addMapPost = (post: Exclude<Post, string>): string | null => {
    if (eventDraft?.venue.posts.some((p) => getPostName(p).toLowerCase() === post.name.toLowerCase())) {
      return 'Another location already uses this name.';
    }
    updateDraft((current) => ({ ...current, venue: { ...current.venue, posts: [...current.venue.posts, post] } }));
    return null;
  };

  const moveMapPost = (postIdx: number, p: LatLng) => {
    updateDraft((current) => {
      const layer = liteVenueLayers(current.venue)[0];
      const found = current.venue.posts[postIdx];
      if (!layer || !found) return current;
      const post = typeof found === 'string' ? { name: found, x: null, y: null } : found;
      const moved = postAt(post, p, layer);
      const posts = [...current.venue.posts];
      posts[postIdx] = moved;
      return {
        ...current,
        venue: { ...current.venue, posts },
        eventPosts: current.eventPosts.map((ep) => (getPostName(ep) === post.name && typeof ep !== 'string' ? { ...ep, lat: moved.lat, lng: moved.lng } : ep)),
      };
    });
  };

  const addMapZone = (zone: Zone): string | null => {
    const zones = eventDraft?.venue.zones ?? [];
    if (zone.isDispatchZone && hasDuplicateZoneName(zone.name, zones.map((z, zoneIdx) => ({ zone: z, layerIdx: 0, zoneIdx })))) {
      return 'Another dispatch zone already uses this name. Give each dispatch zone a unique name.';
    }
    updateDraft((current) => ({ ...current, venue: { ...current.venue, zones: [...(current.venue.zones ?? []), zone] } }));
    return null;
  };

  const removeMapZone = (zoneId: string) => {
    updateDraft((current) => ({ ...current, venue: { ...current.venue, zones: (current.venue.zones ?? []).filter((z) => z.id !== zoneId) } }));
  };

  const handleSaveTeam = (team: TeamDraft) => {
    updateDraft((current) => {
      if (editingTeamIndex === null) return { ...current, staff: [...current.staff, newTeam(team)] };
      if (!current.staff[editingTeamIndex]) return current;
      const staff = [...current.staff];
      staff[editingTeamIndex] = { ...staff[editingTeamIndex]!, team: team.name, members: teamMemberStrings(team) };
      return { ...current, staff };
    });
  };

  const handleDeleteTeam = (idx: number) => {
    updateDraft((current) => ({ ...current, staff: current.staff.filter((_, i) => i !== idx) }));
  };

  const [samName, setSamName] = useState('');
  const [samMemberName, setSamMemberName] = useState('');
  const [samCert, setSamCert] = useState('');

  const handleAddSamUnit = () => {
    if (!samName.trim()) return false;
    updateDraft((current) => ({ ...current, supervisor: [...current.supervisor, newSupervisor(samName, samMemberName, samCert)] }));
    setSamName('');
    setSamMemberName('');
    setSamCert('');
  };

  const handleDeleteSupervisor = (idx: number) => {
    updateDraft((current) => ({ ...current, supervisor: current.supervisor.filter((_, i) => i !== idx) }));
  };

  const handleBulkImport = (staff: Staff[], supervisors: Supervisor[]) => {
    updateDraft((current) => ({
      ...current,
      staff: staff.length > 0 ? [...current.staff, ...staff] : current.staff,
      supervisor: supervisors.length > 0 ? [...current.supervisor, ...supervisors] : current.supervisor,
    }));
    setBulkImportMode(null);
  };

  const handleCreateLiteEvent = async () => {
    if (!eventDraft) return;
    if (!eventDraft.name.trim()) {
      alert('Please enter an event name.');
      return;
    }

    const finalized: LiteEventDraft = {
      ...eventDraft,
      eventEquipment: withEventEquipment(eventDraft.venue.equipment, eventDraft.eventEquipment),
      status: 'active',
      updatedAt: new Date().toISOString(),
      clinics: syncClinicsFromVenue(eventDraft.venue, eventDraft.clinics),
      dispatchZones: syncDispatchZonesFromVenue({ layers: liteVenueLayers(eventDraft.venue) }, eventDraft.dispatchZones),
    };

    await saveLiteEvent(stripUndefined(finalized));

    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(`lite_event_${eventDraft.id}`);
    }

    router.push(`/lite/events/${eventDraft.id}/dispatch`);
  };

  if (loading || !eventDraft) {
    return <LoadingScreen label="Loading Lite setup…" />;
  }

  const sectionData = toSectionData(eventDraft);
  const allPosts = eventDraft.venue.posts;
  const flattenedPosts = allPosts.map((post) => ({ post, layerName: '' }));
  const mapLayer = liteVenueLayers(eventDraft.venue)[0];
  const mapZones = eventDraft.venue.zones ?? [];

  type StepId = 'basics' | 'map' | 'locations' | 'teams' | 'equipment' | 'postschedule' | 'review';
  const STEP_ORDER: StepId[] = ['basics', 'map', 'locations', 'equipment', 'teams', 'postschedule', 'review'];
  const eventEquipment = withEventEquipment(eventDraft.venue.equipment, eventDraft.eventEquipment);

  const hasRequiredBasics = !!eventDraft.name.trim() && !!eventDraft.date;

  const basicsStep = (
    <div className="px-6 pt-4 h-full overflow-y-auto">
      <MetadataSection
        eventData={sectionData}
        setEventData={
          updateSectionData as unknown as React.Dispatch<
            React.SetStateAction<Partial<Event> & { eventEquipment: EventEquipment[] }>
          >
        }
        scheduleFrom={scheduleFrom}
        setScheduleFrom={setScheduleFrom}
        scheduleTo={scheduleTo}
        setScheduleTo={setScheduleTo}
        inputClassNames={inputClassNames}
      />
    </div>
  );

  const mapStep = (
    <div className="px-6 pt-4 h-full min-h-0 flex flex-col gap-3">
      <h2 className="flex-shrink-0 text-surface-light font-semibold text-xl inline-flex items-center gap-1.5">
        Map
        <Tooltip content="Optional. Find the place or type coordinates, then click around the event's area to place locations and areas on it. Requires Wifi." placement="top">
          <CircleHelp className="w-3.5 h-3.5 text-surface-faint" />
        </Tooltip>
      </h2>
      <AreaEditor
        tutorial
        className="min-h-0 flex-1"
        heightClassName="min-h-[240px] flex-1"
        area={eventDraft.venue.area}
        onChange={(area) =>
          updateDraft((current) => {
            const venue = { ...current.venue };
            delete venue.area;
            return { ...current, venue: area ? { ...venue, area } : venue };
          })
        }
      />
    </div>
  );

  const locationListItem = (
    label: string,
    isEditing: boolean,
    editValue: string,
    setEditValue: (v: string) => void,
    onSave: () => void,
    onCancel: () => void,
    onStartEdit: () => void,
    onRemove: () => void,
    key: string,
    extra?: React.ReactNode
  ) => (
    <Card key={key} radius="sm" className="bg-default/40">
      <div className="flex items-center justify-between px-3 py-2 gap-2">
        {isEditing ? (
          <>
            <Input aria-label="Event name"
              value={editValue}
              onValueChange={setEditValue}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onSave();
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  onCancel();
                }
              }}
              size="sm"
              autoFocus
              classNames={inputClassNames}
            />
            <button type="button" onClick={onSave} className="p-1 rounded bg-transparent flex-shrink-0" aria-label="Save">
              <Pencil className="h-4 w-4 text-surface-light" />
            </button>
          </>
        ) : (
          <>
            <span className="text-surface-light font-medium truncate leading-normal">{label}</span>
            <div className="flex items-center gap-2 flex-shrink-0">
              {extra}
              <button type="button" onClick={onStartEdit} className="p-1 rounded bg-transparent" aria-label={`Edit ${label}`}>
                <Pencil className="h-4 w-4 text-surface-light" />
              </button>
              <button type="button" onClick={onRemove} className="p-1 rounded bg-transparent" aria-label={`Delete ${label}`}>
                <Trash2 className="h-4 w-4 text-status-red" />
              </button>
            </div>
          </>
        )}
      </div>
    </Card>
  );

  const locationsHeading = (
    <div className="flex-shrink-0 pb-3 flex items-center justify-between">
      <h2 className="text-surface-light font-semibold text-lg inline-flex items-center gap-1.5">
        Locations
        <Tooltip content="Posts or areas teams can be assigned to and dispatched between during the event (e.g., Main Entrance, First Aid Tent)." placement="top">
          <CircleHelp className="w-3.5 h-3.5 text-surface-faint" />
        </Tooltip>
      </h2>
    </div>
  );

  // Locations added by name; with a map they are placed on it instead.
  const locationsAddRow = (
    <>
      <div className="relative flex-shrink-0 flex gap-2 pb-3">
        <Input aria-label="Location name"
          placeholder="e.g., Main Entrance"
          value={locationInput}
          onValueChange={setLocationInput}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addLocation();
            }
          }}
          variant="flat"
          classNames={inputClassNames}
        />
        <Button onPress={addLocation} className="flex-shrink-0 h-10 px-4 text-sm text-surface-light bg-default/40 hover:bg-default/60">
          Add
        </Button>
        {allPosts.length === 0 && (
          <TutorialTip className="top-10 mt-2 left-0">Name a location teams will work from, then click Add.</TutorialTip>
        )}
      </div>
    </>
  );

  const locationsList = (
    <>
      <div className="space-y-2 pr-2 flex-1 min-h-0 overflow-y-auto">
        {allPosts.map((post, index) =>
          locationListItem(
            getPostName(post),
            editingLocationIndex === index,
            locationEditInput,
            setLocationEditInput,
            saveLocationEdit,
            cancelLocationEdit,
            () => startLocationEdit(index),
            () => removeLocation(index),
            `${getPostName(post)}_${index}`,
            mapLayer ? (
              <PlaceOnMapButton
                name={getPostName(post)}
                onMap={typeof post !== 'string' && typeof post.lat === 'number'}
                isActive={movingPost?.idx === index}
                onPress={() => setMovingPost(movingPost?.idx === index ? null : { idx: index, name: getPostName(post) })}
              />
            ) : undefined
          )
        )}
      </div>
      {mapZones.length > 0 && (
        <div className="flex-shrink-0 pt-3 pb-2 space-y-2">
          <p className="text-surface-light font-semibold text-sm">Areas</p>
          {mapZones.map((zone) => (
            <Card key={zone.id} radius="sm" className="bg-default/40">
              <div className="flex items-center justify-between px-3 py-2 gap-2">
                <span className="inline-flex min-w-0 items-center gap-2 text-surface-light font-medium leading-normal">
                  <span className="h-3 w-3 flex-shrink-0 rounded-full" style={{ backgroundColor: zone.color }} />
                  <span className="truncate">{zone.name}</span>
                  {zone.isDispatchZone && <span className="flex-shrink-0 text-xs text-surface-faint">Dispatch zone</span>}
                </span>
                <button type="button" onClick={() => removeMapZone(zone.id)} className="p-1 rounded bg-transparent flex-shrink-0" aria-label={`Delete ${zone.name}`}>
                  <Trash2 className="h-4 w-4 text-status-red" />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );

  const equipmentColumn = (
    <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
      <div className="flex-shrink-0 pb-3 flex items-center justify-between">
        <h2 className="text-surface-light font-semibold text-lg inline-flex items-center gap-1.5">
          Equipment
          <Tooltip content="Trackable gear (e.g., a gurney or AED) that can be assigned a default location and its status followed during dispatch." placement="top">
            <CircleHelp className="w-3.5 h-3.5 text-surface-faint" />
          </Tooltip>
        </h2>
      </div>
      <div className="relative flex-shrink-0 flex gap-2 pb-3">
        <Input aria-label="Equipment name"
          placeholder="e.g., Gurney 1"
          value={equipmentInput}
          onValueChange={setEquipmentInput}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addEquipment();
            }
          }}
          variant="flat"
          classNames={inputClassNames}
        />
        <Button onPress={addEquipment} className="flex-shrink-0 h-10 px-4 text-sm text-surface-light bg-default/40 hover:bg-default/60">
          Add
        </Button>
        {eventDraft.venue.equipment.length === 0 && (
          <TutorialTip className="top-10 mt-2 left-0">Name a piece of equipment you will track, like a gurney or AED, then click Add.</TutorialTip>
        )}
      </div>
      {/* Wraps the list so the default-location tip can sit under the first item's menu without being clipped by the scroll area. */}
      <div className="relative flex-1 min-h-0 flex flex-col">
        {allPosts.length > 0 && eventDraft.venue.equipment.length > 0 && !eventEquipment.some((e) => e.defaultLocation) && (
          <TutorialTip className="top-[52px] right-12" arrowClassName="right-[116px]">
            Optionally, choose where each item starts from its Default location menu.
          </TutorialTip>
        )}
        <div className="space-y-2 pr-2 flex-1 min-h-0 overflow-y-auto">
          {eventDraft.venue.equipment.map((item, index) =>
            locationListItem(
              item.name,
              editingEquipmentIndex === index,
              equipmentEditInput,
              setEquipmentEditInput,
              saveEquipmentEdit,
              cancelEquipmentEdit,
              () => startEquipmentEdit(index),
              () => removeEquipment(index),
              item.id,
              <div className="flex items-center gap-2">
                <Select
                  aria-label={`Default location for ${item.name}`}
                  placeholder="Default location"
                  size="sm"
                  variant="flat"
                  selectedKeys={eventEquipment[index]?.defaultLocation ? [eventEquipment[index]!.defaultLocation!] : []}
                  onSelectionChange={(keys) => setEquipmentDefaultLocation(item.id, (Array.from(keys)[0] as string | undefined) || undefined)}
                  classNames={{ ...selectClassNames, base: 'w-44' }}
                >
                  {allPosts.map((post) => (
                    <SelectItem key={getPostName(post)}>{getPostName(post)}</SelectItem>
                  ))}
                </Select>
                <EquipmentTeamSelect
                  itemName={item.name}
                  units={[...eventDraft.staff.map((s) => s.team), ...eventDraft.supervisor.map((s) => s.team)]}
                  value={eventEquipment[index] ? equipmentHolderUnit(eventEquipment[index]!) : ''}
                  onChange={(unit) => setEquipmentHolder(item.name, unit)}
                  classNames={selectClassNames}
                />
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );

  // With a map, the list sits beside it (locations can be placed on it, as in
  // venue setup's GeoLocationsEditor); without one, the list fills the step.
  const locationsStep = mapLayer ? (
    <GeoLocationsEditor
      className="h-full px-6 pt-4"
      layer={mapLayer}
      onAddPost={addMapPost}
      onMovePost={moveMapPost}
      onAddZone={addMapZone}
      moving={movingPost}
      onMovingDone={() => setMovingPost(null)}
      heading={locationsHeading}
      tutorial
    >
      {locationsList}
    </GeoLocationsEditor>
  ) : (
    <div className="flex h-full px-6 pt-4">
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {locationsHeading}
        {locationsAddRow}
        {locationsList}
      </div>
    </div>
  );

  // Same layout as Locations, with the map shown for reference.
  const equipmentStep = mapLayer ? (
    <div className="flex h-full gap-4 px-6 pt-4">
      <div className="flex w-[420px] flex-shrink-0 flex-col min-h-0">{equipmentColumn}</div>
      <div className="relative flex-1 min-w-0 overflow-hidden rounded-sm">
        <GeoLayerMap
          className="absolute inset-0"
          layer={mapLayer}
          extraPins={geoEquipmentPins(mapLayer, eventEquipment.map((e) => ({ ...e, location: e.defaultLocation })))}
        />
      </div>
    </div>
  ) : (
    <div className="flex h-full px-6 pt-4">{equipmentColumn}</div>
  );

  // supervisors under the teams on phones, beside them from md up
  const teamsSupervisorsStep = (
    <div className="h-full space-y-8 overflow-y-auto px-6 pt-4 pb-2 md:grid md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] md:gap-10 md:space-y-0 md:overflow-visible">
      <div className="min-h-0 min-w-0">
        <TeamStaffingSection
          staff={eventDraft.staff}
          onDeleteTeam={handleDeleteTeam}
          onEditTeam={(idx) => {
            setEditingTeamIndex(idx);
            setIsTeamModalOpen(true);
          }}
          onAddTeam={() => {
            setEditingTeamIndex(null);
            setIsTeamModalOpen(true);
          }}
          onUploadCSV={() => setBulkImportMode('team')}
          addTeamHint="Click Add team to create your first team."
        />
      </div>
      <div className="min-h-0 min-w-0">
        <SupervisorStaffingSection
          supervisors={eventDraft.supervisor}
          onDeleteSupervisor={handleDeleteSupervisor}
          onUploadCSV={() => setBulkImportMode('supervisor')}
          onAddSupervisor={() => setIsSupervisorModalOpen(true)}
        />
      </div>
    </div>
  );

  const postScheduleStep = (
    <div className="h-full min-h-0 overflow-y-auto px-6 pt-4 pb-2">
      <div className={`grid grid-cols-1 gap-x-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]`}>
        <PostsSelectionSection
          hasVenue
          postsEnabled={postsEnabled}
          setPostsEnabled={setPostsEnabled}
          flattenedPosts={flattenedPosts}
          allPosts={allPosts}
          getPostName={getPostName}
          eventData={sectionData}
          setEventData={updateSectionData}
          lastSelectedPostIndex={lastSelectedPostIndex}
          setLastSelectedPostIndex={setLastSelectedPostIndex}
          selectClassNames={selectClassNames}
          postsHint={eventDraft.eventPosts.length === 0 ? 'Tick the locations teams are posted at, or click All. Turn posts Off to go without a schedule.' : undefined}
        />
        <PostingScheduleSection
          postsEnabled={postsEnabled}
          scheduleBy={scheduleBy}
          setScheduleBy={setScheduleBy}
          scheduleChips={scheduleChips}
          setScheduleChips={setScheduleChips}
          editingChipId={editingChipId}
          setEditingChipId={setEditingChipId}
          editingChipValue={editingChipValue}
          setEditingChipValue={setEditingChipValue}
          setPostingTimes={(updater) =>
            updateDraft((current) => ({ ...current, postingTimes: updater(current.postingTimes || []) }))
          }
          inputClassNames={inputClassNames}
        />
      </div>
    </div>
  );

  const reviewColumns: ReviewColumn[] = [
    {
      id: 'basics',
      label: 'Event Configuration',
      fields: [
        ...eventConfigReviewFields({
          name: eventDraft.name,
          date: eventDraft.date,
          scheduleFrom,
          scheduleTo,
          surgeLimitPercent: eventDraft.surgeLimitPercent,
          pendingTransportSurgeThreshold: eventDraft.pendingTransportSurgeThreshold,
          unassignedCallSurgeSeconds: eventDraft.unassignedCallSurgeSeconds,
        }),
      ],
    },
    {
      id: 'locations',
      label: 'Locations',
      fields: [
        { label: 'Map', value: mapLayer ? 'Area marked' : 'None' },
        { label: 'Locations', value: countLabel(allPosts.length, 'location') },
        ...(mapZones.length ? [{ label: 'Areas', value: countLabel(mapZones.length, 'area') }] : []),
      ],
    },
    {
      id: 'teams',
      label: 'Staff Assignments',
      fields: [
        ...staffReviewFields(eventDraft.staff.length, eventDraft.supervisor.length),
      ],
    },
    {
      id: 'equipment',
      label: 'Equipment',
      fields: [{ label: 'Equipment', value: countLabel(eventDraft.venue.equipment.length, 'item') }],
    },
    {
      id: 'postschedule',
      label: 'Post schedule',
      fields: [
        {
          label: 'Post schedule',
          value: postScheduleReviewValue(postsEnabled, eventDraft.eventPosts.length, scheduleChips.length),
        },
      ],
    },
  ];

  const reviewStep = (
    <div className="px-6 pt-4 h-full overflow-y-auto space-y-4">
      <h2 className="text-surface-light font-semibold text-xl mb-1">Review</h2>
      <ReviewColumns columns={reviewColumns} onEdit={setCurrentStepId} />
    </div>
  );

  const steps: WizardStep[] = [
    { id: 'basics', label: 'Event Configuration', component: basicsStep, isComplete: hasRequiredBasics, needsAction: !hasRequiredBasics },
    { id: 'map', label: 'Map', showsTitle: true, component: mapStep, isComplete: hasRequiredBasics },
    { id: 'locations', label: 'Locations', showsTitle: true, component: locationsStep, isComplete: hasRequiredBasics },
    { id: 'equipment', label: 'Equipment', showsTitle: true, component: equipmentStep, isComplete: hasRequiredBasics },
    { id: 'teams', label: 'Staff Assignments', component: teamsSupervisorsStep, isComplete: hasRequiredBasics },
    { id: 'postschedule', label: 'Post schedule', component: postScheduleStep, isComplete: hasRequiredBasics },
    { id: 'review', label: 'Review', showsTitle: true, component: reviewStep, isComplete: hasRequiredBasics },
  ];

  const { isFirstStep, isLastStep, goNext, goBack } = getStepNavigation(STEP_ORDER, currentStepId, setCurrentStepId);

  // Whether the user has entered anything in each step yet (Skip until then).
  const stepHasInput: Record<StepId, boolean> = {
    basics: true,
    map: !!eventDraft.venue.area,
    locations: allPosts.length > 0 || mapZones.length > 0 || !!locationInput.trim(),
    equipment: eventDraft.venue.equipment.length > 0 || !!equipmentInput.trim(),
    teams: eventDraft.staff.length > 0 || eventDraft.supervisor.length > 0,
    postschedule: !postsEnabled || eventDraft.eventPosts.length > 0,
    review: true,
  };

  const backButton = !isFirstStep && (
    <NavButton kind="back" onPress={goBack}>
      Back
    </NavButton>
  );

  const primaryButton = isLastStep ? (
    <Button size="md" onPress={handleCreateLiteEvent} className="px-6 bg-accent hover:bg-accent/90 text-accent-foreground">
      {primaryStepLabel(isLastStep, stepHasInput[currentStepId as StepId])}
    </Button>
  ) : (
    <NavButton kind="next" onPress={goNext} isDisabled={currentStepId === 'basics' && !hasRequiredBasics}>
      {primaryStepLabel(isLastStep, stepHasInput[currentStepId as StepId])}
    </NavButton>
  );

  return (
    <main className="relative bg-surface-deepest text-surface-light h-full overflow-hidden leading-none">
      <h1 className="sr-only">Set up an event</h1>
      <div className="relative z-10 max-w-[1360px] mx-auto h-full overflow-hidden flex flex-col">
        <div className="px-6 pt-4 flex-shrink-0">
          <StepProgress steps={steps} currentStepId={currentStepId} onStepChange={setCurrentStepId} />
        </div>
        <div className="flex-1 min-h-0 overflow-hidden">
          <div className="flex flex-col h-full relative overflow-hidden">
            <div className="flex-1 flex flex-col overflow-hidden pt-2 pb-1">
              <WizardShell
                steps={steps}
                currentStepId={currentStepId}
                onStepChange={setCurrentStepId}
                hideProgress
                className="flex-1 min-h-0 px-0"
              />
            </div>
            <div className="flex items-center justify-between px-6 py-2.5 flex-shrink-0">
              <div>{backButton}</div>
              <LiteStorageNotice className="hidden md:block max-w-3xl px-4 text-center leading-snug" />
              <div>{primaryButton}</div>
            </div>
          </div>
        </div>
      </div>

      <AddTeamModal
        isOpen={isTeamModalOpen}
        onClose={() => {
          setIsTeamModalOpen(false);
          setEditingTeamIndex(null);
        }}
        mode={editingTeamIndex !== null ? 'edit' : 'create'}
        titleOverride={editingTeamIndex !== null ? 'Edit Team' : 'Add New Team'}
        submitLabelOverride={editingTeamIndex !== null ? 'Save Changes' : undefined}
        existingTeamNames={eventDraft.staff.map((s) => s.team).filter((_, i) => i !== editingTeamIndex)}
        initialTeam={editingTeamIndex !== null ? teamDraftFromStaff(eventDraft.staff[editingTeamIndex]) : undefined}
        onSave={(team) => handleSaveTeam(team)}
        roles={LICENSES.map((name) => ({ name, fullName: name }))}
      />

      <AddSupervisorModal
        isOpen={isSupervisorModalOpen}
        onClose={() => setIsSupervisorModalOpen(false)}
        mode="create"
        onSubmit={handleAddSamUnit}
        titleOverride="Add New Supervisor"
        teamName={samName}
        setTeamName={setSamName}
        existingNames={eventDraft.supervisor.map((s) => s.team)}
        memberName={samMemberName}
        setMemberName={setSamMemberName}
        memberCert={samCert}
        setMemberCert={setSamCert}
        roles={LICENSES.map((name) => ({ name, fullName: name }))}
      />

      <BulkImportModal
        isOpen={bulkImportMode !== null}
        onClose={() => setBulkImportMode(null)}
        mode={bulkImportMode || 'team'}
        roles={LICENSES.map((name) => ({ name, fullName: name }))}
        existingTeamNames={
          bulkImportMode === 'supervisor' ? eventDraft.supervisor.map((s) => s.team) : eventDraft.staff.map((s) => s.team)
        }
        onImport={handleBulkImport}
      />
    </main>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<LoadingScreen />}>
      <LiteCreateContent />
    </Suspense>
  );
}
