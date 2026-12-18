'use client';

import { useRouter, useParams, useSearchParams } from 'next/navigation';
import React, { useEffect, useRef, useState } from 'react';
import { Event, Venue, Staff, Supervisor, Post, EventEquipment } from '@/app/types';
import { auditLog, authService, dbService } from '@/lib/services';
import { Button, Card } from '@heroui/react';
import { ChevronLeft, ChevronRight } from '@/components/ui/icons';
import { syncClinicsFromVenue } from '@/lib/clinics';
import { syncDispatchZonesFromVenue } from '@/lib/zones';
import MapZoomControls from '@/components/ui/map-zoom-controls';
import { useScheduleGeneration } from '@/hooks/useScheduleGeneration';
import { scheduleTimesToWindow } from '@/lib/scheduleUtils';
import { useCertifications } from '@/hooks/useCertifications';
import { useRoster } from '@/hooks/useRoster';
import { recordStaffed, staffedNames } from '@/lib/roster';
import MetadataSection from '@/components/event-create/MetadataSection';
import TeamStaffingSection from '@/components/event-create/TeamStaffingSection';
import SupervisorStaffingSection from '@/components/event-create/SupervisorStaffingSection';
import PostingScheduleSection from '@/components/event-create/PostingScheduleSection';
import { EquipmentSelectionSection, PostsSelectionSection } from '@/components/event-create/PostsEquipmentSection';
import { VehiclesSection } from '@/components/event-create/VehiclesSection';
import { eventVehicles, throughVehicle, venueVehicles } from '@/lib/vehicles';
import { todayCalendarDay } from '@/lib/eventDate';
import { WizardShell, StepProgress, ReviewColumns, NavButton, type WizardStep, type ReviewColumn } from '@/components/wizard';
import { countLabel, eventConfigReviewFields, staffReviewFields, postScheduleReviewValue, getStepNavigation, primaryStepLabel } from '@/components/wizard/eventReview';
import { randomId, stripUndefined } from '@/lib/utils';
import AddTeamModal, { TeamDraft } from '@/components/modals/event/addteammodal';
import AddSupervisorModal from '@/components/modals/event/addsupervisormodal';
import BulkImportModal from '@/components/modals/event/bulkimportmodal';
import { VenueMapWithPosts } from '@/components/modals/event/venuemapmodal';
import dynamic from 'next/dynamic';
import { isGeoLayer } from '@/lib/geo/layers';

// The live map for venues with an aligned image or a drawn area (P8, D64), loaded only when needed.
const GeoLayerMap = dynamic(() => import('@/components/geo/GeoLayerMap'), { ssr: false });
import { geoEquipmentPins } from '@/components/dispatch/geoPins';
import { MAP_CHECKER_BG } from '@/lib/mapStyles';
import { useZoomPan } from '@/hooks/useZoomPan';
import { newSupervisor, newTeam, teamDraftFromStaff, teamMemberStrings } from '@/lib/teamDraft';
import { EVENT_INPUT_CLASSNAMES, EVENT_SELECT_CLASSNAMES } from '@/components/event-create/fieldClassNames';
import LoadingScreen from '@/components/ui/loading-screen';
import { NEW_EVENT_ID } from '@/lib/newEvent';
import { saveCalendarEntry } from '@/lib/calendar';
import { venueStandardPosts } from '@/lib/standardPosts';

import { withMember } from '@/extensions';
import { useIsMobile } from '@/hooks/use-mobile';
import SetupOnComputer from '@/components/layout/setup-on-computer';
import { SettingsBlock } from '@/components/settings/blocks';
import { useMapFocus } from '@/hooks/useMapFocus';

// Helper to get post name regardless of type
const getPostName = (post: Post): string => {
  return typeof post === 'string' ? post : post.name;
};

// Migrate old venue format (posts/mapUrl on the venue) to the layered format.
const withLayers = (venue: Venue): Venue =>
  venue.layers
    ? venue
    : {
        ...venue,
        layers: [{
          id: randomId(),
          name: 'Main Floor',
          posts: venue.posts || [],
          mapUrl: venue.mapUrl,
        }],
      };

export default function EventCreation() {
  // Setup needs a big screen: phones get a note instead (scheduled events still launch from their page).
  const isPhone = useIsMobile();
  const router = useRouter();
  const params = useParams();
  const eventId = params?.eventId as string | undefined;
  const searchParams = useSearchParams();
  // A new event isn't written until handleSubmit; until then it only has the
  // venue it's being built for.
  const isNew = eventId === NEW_EVENT_ID;
  const newEventVenueId = searchParams?.get('venueId') ?? null;
  // Scheduling ahead (the calendar, src/lib/calendar.ts): the same setup, but the last step puts the event on the
  // calendar as 'scheduled' instead of launching it. `date` starts a new one on the day picked there.
  const scheduleParam = searchParams?.get('schedule') === '1';
  const dateParam = searchParams?.get('date') ?? null;

  const { certifications } = useCertifications();
  const { roster, isAdmin: rosterAdmin } = useRoster();

  const [loading, setLoading] = useState(true);
  const [eventData, setEventData] = useState<Partial<Event> & { eventEquipment: EventEquipment[] }>({
    name: '',
    date: dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : todayCalendarDay(),
    venue: {} as Venue,
    staff: [],
    supervisor: [],
    postingTimes: [],
    userId: '',
    calls: [],
    eventPosts: [],
    eventEquipment: [],
    surgeLimitPercent: 70,
    pendingTransportSurgeThreshold: 3,
    unassignedCallSurgeSeconds: 120,
  });

  const scheduling = scheduleParam || eventData.status === 'scheduled';

  // A venue with no equipment of its own skips the Equipment step entirely, and one without vehicles the Vehicles step.
  const hasVenueEquipment = (eventData.venue?.equipment?.length ?? 0) > 0;
  const hasVenueVehicles = !!eventData.venue?.vehiclesEnabled;
  type StepId = 'basics' | 'teams' | 'equipment' | 'vehicles' | 'postschedule' | 'review';
  const STEP_ORDER: StepId[] = [
    'basics',
    'teams',
    ...(hasVenueEquipment ? (['equipment'] as const) : []),
    ...(hasVenueVehicles ? (['vehicles'] as const) : []),
    'postschedule',
    'review',
  ];
  const [currentStepId, setCurrentStepId] = useState<string>('basics');
  const [currentLayer, setCurrentLayer] = useState(0);
  const [isTeamModalOpen, setIsTeamModalOpen] = useState(false);
  const [editingTeamIndex, setEditingTeamIndex] = useState<number | null>(null);
  const [isSupervisorModalOpen, setIsSupervisorModalOpen] = useState(false);
  const [bulkImportMode, setBulkImportMode] = useState<'team' | 'supervisor' | null>(null);
  
  const containerRef = useRef<HTMLDivElement>(null);
  const [, setContainerSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const imgRef = useRef<HTMLImageElement>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // A new event's TAK settings, held until the event exists (TakMapModeChoice
  // saves them itself for an existing event).
  const [pendingByExtension, setPendingByExtension] = useState<Record<string, unknown>>({});

  // Rows in the Locations and Equipment lists point their item out on the map, as the dispatch map does.
  const postFocus = useMapFocus();
  const equipmentFocus = useMapFocus();
  // Pan/zoom for the map panel (VenueMapWithPosts), with the dispatch map modal's limits.
  const { scale, position, isPanning, handleWheel, handleMouseDown, handleMouseMove, handleMouseUp, zoomIn, zoomOut, resetZoom } = useZoomPan({
    minScale: 0.5,
    maxScale: 3,
  });

  // On by default (as in Lite); unchecking Enable Posts leaves the event without a posting schedule.
  const [postsEnabled, setPostsEnabled] = useState(true);

  // enabled must track postsEnabled — without it, postingTimes is always
  // generated regardless of whether "Enable Posts" is checked, which made
  // the navbar's "Posting Schedule" item show up for every event (it goes
  // off event.postingTimes.length > 0).
  const {
    scheduleFrom,
    setScheduleFrom,
    scheduleTo,
    setScheduleTo,
    scheduleBy,
    setScheduleBy,
    postingTimes,
  } = useScheduleGeneration({ initialBy: '480', enabled: postsEnabled });

  const [samName, setSamName] = useState('');
  const [samMemberName, setSamMemberName] = useState('');
  const [samCert, setSamCert] = useState('');
  const [lastSelectedPostIndex, setLastSelectedPostIndex] = useState<number | null>(null);
  const [scheduleChips, setScheduleChips] = useState<{ id: string; time: string; editable: boolean }[]>([]);
  const [editingChipId, setEditingChipId] = useState<string | null>(null);
  const [editingChipValue, setEditingChipValue] = useState('');

  // Recompute container size on resize
  useEffect(() => {
    const update = () => {
      const el = containerRef.current;
      if (!el) return;
      setContainerSize({ width: el.clientWidth, height: el.clientHeight });
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  // Generate schedule chips based on time range and interval
  useEffect(() => {
    const times = postingTimes;
    if (times.length === 0) {
      setScheduleChips([]);
      setEventData(prev => ({ ...prev, postingTimes: [] }));
      return;
    }

    const chips = times.map((timeStr) => ({
      id: randomId(),
      time: timeStr,
      editable: false,
    }));

    setScheduleChips(chips);
    setEventData(prev => ({ ...prev, postingTimes: times }));
  }, [postingTimes]);

  // Keep the event's own start/end — used for reporting (the summary
  // page's analytics window) independent of whether auto-posting is
  // enabled — in sync with the Schedule section's From/To fields.
  useEffect(() => {
    const { start, end } = scheduleTimesToWindow(eventData.date || todayCalendarDay(), scheduleFrom, scheduleTo);
    setEventData(prev => ({ ...prev, scheduleStart: start, scheduleEnd: end }));
  }, [scheduleFrom, scheduleTo, eventData.date]);

  // Autosave postingTimes to an existing draft event document when they change.
  // Debounced to avoid excessive writes while the user is adjusting inputs. A
  // new event has no document yet — everything is saved by handleSubmit.
  useEffect(() => {
    if (!eventId || isNew) return;
    const times = eventData.postingTimes || [];
    const timeout = setTimeout(async () => {
      try {
        await dbService.updateDocument('events', eventId, stripUndefined({ postingTimes: times }) as Record<string, unknown>);
      } catch (err) {
        console.error('Failed to autosave postingTimes:', err);
      }
    }, 600);

    return () => clearTimeout(timeout);
  }, [eventId, isNew, eventData.postingTimes]);

  type FirestoreTimestamp = { seconds: number; nanoseconds: number };

  useEffect(() => {
    if (!eventId) return;

    // New event: only load the venue it's being built for.
    const fetchVenue = async () => {
      try {
        if (!newEventVenueId) {
          console.error('No venue given for the new event!');
          return;
        }
        const venueSnap = await dbService.getDocument<Venue>('venues', newEventVenueId);
        if (venueSnap.exists && venueSnap.data) {
          const venue = withLayers({ ...venueSnap.data, id: newEventVenueId });
          // Every piece of the venue's equipment starts selected, at the venue's own default location; its
          // standard posts (if it has any) start selected as the event's posts.
          const standard = venueStandardPosts(venue);
          setEventData(prev => ({
            ...prev,
            venue,
            eventEquipment: (venue.equipment || []).map((e) => ({ ...e, defaultLocation: e.location })),
            ...(standard.length && !(prev.eventPosts || []).length ? { eventPosts: standard } : {}),
          }));
        } else {
          console.error('Venue document does not exist!');
        }
      } catch (error) {
        console.error('Error fetching venue:', error);
      } finally {
        setLoading(false);
      }
    };

    const fetchEvent = async () => {
      try {
        const docSnap = await dbService.getDocument<Event>('events', eventId);

        if (docSnap.exists && docSnap.data) {
          const data = docSnap.data;

          let dateString = '';
          if (typeof data.date === 'string') {
            const d = new Date(data.date);
            dateString = isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
          } else if (
            typeof data.date === 'object' &&
            data.date !== null &&
            'seconds' in data.date &&
            typeof (data.date as FirestoreTimestamp).seconds === 'number'
          ) {
            const ts = data.date as FirestoreTimestamp;
            const d = new Date(ts.seconds * 1000);
            dateString = d.toISOString().split('T')[0];
          }

          // Ensure eventEquipment is initialized and venue structure is preserved
          setEventData({
            ...data,
            date: dateString,
            eventEquipment: data.eventEquipment || [],
            venue: data.venue ? withLayers(data.venue) : {} as Venue,
          });
        } else {
          console.error('Event document does not exist!');
        }
      } catch (error) {
        console.error('Error fetching event:', error);
      } finally {
        setLoading(false);
      }
    };

    if (isNew) fetchVenue();
    else fetchEvent();
  }, [eventId, isNew, newEventVenueId]);

  const handleSaveTeam = (team: TeamDraft, editIdx: number | null) => {
    setEventData(prev => {
      if (editIdx === null) return { ...prev, staff: [...(prev.staff || []), newTeam(team)] };
      const staff = [...(prev.staff || [])];
      staff[editIdx] = { ...staff[editIdx]!, team: team.name, members: teamMemberStrings(team) };
      return { ...prev, staff };
    });
  };

  const handleAddSamUnit = () => {
    if (!samName.trim()) return false;
    setEventData(prev => ({
      ...prev,
      supervisor: [...(prev.supervisor || []), newSupervisor(samName, samMemberName, samCert)]
    }));
    setSamName('');
    setSamMemberName('');
    setSamCert('');
  };

  const handleBulkImport = (staff: Staff[], supervisors: Supervisor[]) => {
    setEventData(prev => ({
      ...prev,
      staff: staff.length > 0 ? [...(prev.staff || []), ...staff] : prev.staff,
      supervisor: supervisors.length > 0 ? [...(prev.supervisor || []), ...supervisors] : prev.supervisor,
    }));
    setBulkImportMode(null);
  };

  const handleSubmit = async () => {
    if (isSubmitting) return;
    const user = authService.currentUser;
    if (!user) {
      alert('You must be logged in to create an event.');
      return;
    }
    if (!eventData.name?.trim()) {
      alert('Please enter an event name.');
      return;
    }
    const dateValue = new Date(eventData.date!);
    if (isNaN(dateValue.getTime())) {
      alert('Invalid event date');
      return;
    }

    setIsSubmitting(true);
    try {
      // Compute postingTimes right before save in case state hasn't flushed.
      const computedTimes = postingTimes;

      const fields = {
        ...eventData,
        postingTimes: computedTimes.length > 0 ? computedTimes : eventData.postingTimes,
        // Populate clinics and dispatch zones from the venue's designated posts right before save.
        clinics: syncClinicsFromVenue(eventData.venue, eventData.clinics),
        dispatchZones: syncDispatchZonesFromVenue(eventData.venue, eventData.dispatchZones),
        // With vehicles off, equipment the venue keeps on a vehicle starts where that vehicle is kept.
        eventEquipment: eventData.vehiclesEnabled
          ? eventData.eventEquipment
          : eventData.eventEquipment.map((e) => ({ ...e, defaultLocation: throughVehicle({ location: e.defaultLocation }, venueVehicles(eventData.venue)).location })),
        // An existing event keeps its owner (an admin may be changing someone else's scheduled event).
        userId: isNew ? user.uid : eventData.userId || user.uid,
        date: dateValue.toISOString(),
        status: scheduling ? ('scheduled' as const) : ('active' as const),
      };

      // This is the first write for a new event. An older draft (created
      // before events were deferred) is updated in place, unless it has since
      // been cleaned up.
      const draftExists = !isNew && !!eventId && (await dbService.getDocument('events', eventId)).exists;
      let eventDocId: string;
      if (draftExists) {
        await dbService.updateDocument('events', eventId!, stripUndefined({
          ...fields,
          updatedAt: new Date().toISOString(),
        }) as Record<string, unknown>);
        eventDocId = eventId!;
      } else {
        eventDocId = await dbService.addDocument('events', stripUndefined({
          ...fields,
          createdAt: new Date().toISOString(),
        }));
      }
      if (!draftExists) void auditLog.record({ action: 'event.create', eventId: eventDocId, target: eventData.name });
      if (rosterAdmin) void recordStaffed(eventDocId, staffedNames(fields));
      if (!draftExists) {
        for (const x of withMember('eventCreate')) {
          if (!x.eventCreate.afterCreate) continue;
          try {
            await x.eventCreate.afterCreate(eventDocId, eventData, pendingByExtension[x.id]);
          } catch (err) {
            console.error(`Failed to save ${x.id} settings:`, err);
            alert(`Event created, but some of its settings could not be saved: ${(err as Error).message}`);
          }
        }
      }
      // Admins keep the calendar in step; it only shows what they write.
      if (rosterAdmin) await saveCalendarEntry({ ...(fields as unknown as Event), id: eventDocId });
      if (scheduling) {
        // On the calendar until it is launched (from the calendar or the venues tab).
        router.replace(`/calendar?day=${encodeURIComponent(eventData.date ?? '')}`);
        return;
      }
      for (const x of withMember('eventCreate')) x.eventCreate.onOpen?.(eventDocId, pendingByExtension[x.id]);
      // Replace, so Back from dispatch can't return to the builder and create the event twice.
      router.replace(`/events/${eventDocId}/dispatch`);
    } catch (error) {
      console.error('Creation failed:', error);
      alert(`Creation failed: ${(error as Error).message}`);
      setIsSubmitting(false);
    }
  };


  useEffect(() => {
    if (eventData.venue && Object.keys(eventData.venue).length > 0) {
    }
  }, [eventData.venue]);

  // Debug effect to find overflow source
  // (debugging useEffect removed)

  if (loading) return <LoadingScreen label="Loading event data…" />;
  
  const hasVenue = Boolean(eventData.venue?.name && eventData.venue?.layers?.length);
  const currentVenueLayer = eventData.venue?.layers?.[currentLayer];
  const currentIsGeo = !!currentVenueLayer && isGeoLayer(currentVenueLayer);
  const hasMap = hasVenue && (Boolean(currentVenueLayer?.mapUrl) || currentIsGeo);
  const allPosts = hasVenue ? (eventData.venue?.layers?.flatMap(layer => layer.posts || []) || []) : [];
  const flattenedPosts = hasVenue ? (eventData.venue?.layers?.flatMap(layer => (layer.posts || []).map(p => ({ post: p, layerName: layer.name }))) || []) : [];

  

  const inputClassNames = EVENT_INPUT_CLASSNAMES;
  const selectClassNames = EVENT_SELECT_CLASSNAMES;

  const handleDeleteTeam = (idx: number) => {
    setEventData(prev => ({
      ...prev,
      staff: (prev.staff || []).filter((_, i) => i !== idx),
    }));
  };

  const handleDeleteSupervisor = (idx: number) => {
    setEventData(prev => ({
      ...prev,
      supervisor: (prev.supervisor || []).filter((_, i) => i !== idx),
    }));
  };

  // Two columns like Settings: name, times and advanced on the left; the venue and packs' settings on the right.
  const venueForSummary = eventData.venue;
  const floorCount = venueForSummary?.layers?.length ?? 0;
  const locationCount = venueForSummary?.layers?.length
    ? venueForSummary.layers.reduce((n, l) => n + (l.posts?.length ?? 0), 0)
    : venueForSummary?.posts?.length ?? 0;
  const leadCount = venueForSummary?.leads?.length ?? 0;
  const basicsStep = (
    <div className="h-full overflow-y-auto px-6 pt-4 pb-2">
      <div className="mx-auto grid w-full max-w-6xl gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <MetadataSection
          eventData={eventData}
          setEventData={setEventData}
          scheduleFrom={scheduleFrom}
          setScheduleFrom={setScheduleFrom}
          scheduleTo={scheduleTo}
          setScheduleTo={setScheduleTo}
          inputClassNames={inputClassNames}
        />
        <div className="flex min-w-0 flex-col gap-6">
          {venueForSummary && (
            <SettingsBlock title="Venue">
              <p className="pt-3 text-surface-light">{venueForSummary.name || 'Untitled venue'}</p>
              <p className="text-sm text-surface-faint">
                {[
                  venueForSummary.address,
                  floorCount ? `${floorCount} ${floorCount === 1 ? 'floor' : 'floors'}` : '',
                  `${locationCount} ${locationCount === 1 ? 'location' : 'locations'}`,
                  leadCount ? `${leadCount} ${leadCount === 1 ? 'lead' : 'leads'}` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </SettingsBlock>
          )}
          {eventId && authService.currentUser &&
            // Extension packs' settings on the basics step (e.g. a map mode), saved once the event exists.
            withMember('eventCreate').map(({ id, eventCreate: { Settings } }) =>
              Settings ? (
                <Settings
                  key={id}
                  eventId={isNew ? null : eventId}
                  uid={authService.currentUser!.uid}
                  event={eventData}
                  setEvent={(update) => setEventData((prev) => ({ ...prev, ...update(prev) }))}
                  layers={eventData.venue?.layers ?? []}
                  onPendingChange={(pending) => setPendingByExtension((prev) => ({ ...prev, [id]: pending }))}
                />
              ) : null
            )}
        </div>
      </div>
    </div>
  );

  // supervisors under the teams on phones, beside them from md up
  const teamsSupervisorsStep = (
    <div className="h-full space-y-8 overflow-y-auto px-6 pt-4 pb-2 md:grid md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] md:gap-10 md:space-y-0 md:overflow-visible">
      <div className="min-h-0 min-w-0">
        <TeamStaffingSection
          staff={eventData.staff || []}
          roster={roster}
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
        />
      </div>
      <div className="min-h-0 min-w-0">
        <SupervisorStaffingSection
          supervisors={eventData.supervisor || []}
          roster={roster}
          onDeleteSupervisor={handleDeleteSupervisor}
          onUploadCSV={() => setBulkImportMode('supervisor')}
          onAddSupervisor={() => setIsSupervisorModalOpen(true)}
        />
      </div>
    </div>
  );

  const equipmentStep = (
    <div className="flex flex-col h-full overflow-hidden px-3 pt-3">
      <div className="flex-shrink-0 pb-2 flex items-center justify-between">
        <h3 className="text-surface-light font-semibold text-xl">Equipment</h3>
      </div>
      <EquipmentSelectionSection
        hasVenue={hasVenue}
        eventData={eventData as Partial<Event> & { venue: Venue; eventEquipment: EventEquipment[] }}
        setEventData={setEventData as React.Dispatch<React.SetStateAction<Partial<Event> & { venue: Venue; eventEquipment: EventEquipment[] }>>}
        selectClassNames={selectClassNames}
        allPosts={allPosts}
        getPostName={getPostName}
        vehicleNames={eventVehicles(eventData).map((v) => v.name)}
        rowFocus={equipmentFocus}
      />
    </div>
  );

  const vehiclesStep = (
    <div className="flex flex-col h-full overflow-hidden px-3 pt-4">
      <div className="flex-shrink-0 pb-3 pl-3 flex items-center justify-between">
        <h3 className="text-surface-light font-semibold text-xl">Vehicles</h3>
      </div>
      <VehiclesSection
        eventData={eventData as Partial<Event> & { venue: Venue; eventEquipment: EventEquipment[] }}
        setEventData={setEventData as React.Dispatch<React.SetStateAction<Partial<Event> & { venue: Venue; eventEquipment: EventEquipment[] }>>}
        locations={allPosts.map(getPostName)}
        selectClassNames={selectClassNames}
      />
    </div>
  );

  const postScheduleStep = (
    <div className="h-full min-h-0 overflow-y-auto px-6 pt-4 pb-2">
      <div className={`grid grid-cols-1 gap-x-10 ${hasMap ? '' : 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]'}`}>
        <PostsSelectionSection
          hasVenue={hasVenue}
          postsEnabled={postsEnabled}
          setPostsEnabled={setPostsEnabled}
          flattenedPosts={flattenedPosts}
          allPosts={allPosts}
          getPostName={getPostName}
          eventData={eventData as Partial<Event> & { venue: Venue; eventEquipment: EventEquipment[] }}
          setEventData={setEventData as React.Dispatch<React.SetStateAction<Partial<Event> & { venue: Venue; eventEquipment: EventEquipment[] }>>}
          lastSelectedPostIndex={lastSelectedPostIndex}
          setLastSelectedPostIndex={setLastSelectedPostIndex}
          selectClassNames={selectClassNames}
          rowFocus={postFocus}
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
            setEventData((prev) => ({
              ...prev,
              postingTimes: updater(prev.postingTimes || []),
            }))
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
          name: eventData.name,
          includeVenue: true,
          venueName: eventData.venue?.name,
          date: eventData.date,
          scheduleFrom,
          scheduleTo,
          callTime: eventData.callTime,
          surgeLimitPercent: eventData.surgeLimitPercent,
          pendingTransportSurgeThreshold: eventData.pendingTransportSurgeThreshold,
          unassignedCallSurgeSeconds: eventData.unassignedCallSurgeSeconds,
        }),
      ],
    },
    {
      id: 'teams',
      label: 'Staff Assignments',
      fields: [
        ...staffReviewFields((eventData.staff || []).length, (eventData.supervisor || []).length),
      ],
      warning: (eventData.staff || []).length === 0 ? 'No teams yet. They can be added on the dispatch page too.' : undefined,
    },
    ...(hasVenueEquipment
      ? [
          {
            id: 'equipment',
            label: 'Equipment',
            fields: [
              { label: 'Equipment', value: countLabel(eventData.eventEquipment.length, 'item') },
            ],
          },
        ]
      : []),
    ...(hasVenueVehicles
      ? [
          {
            id: 'vehicles',
            label: 'Vehicles',
            fields: [
              { label: 'Vehicles', value: eventData.vehiclesEnabled ? countLabel(eventVehicles(eventData).length, 'vehicle') : 'Off' },
            ],
          },
        ]
      : []),
    {
      id: 'postschedule',
      label: 'Post schedule',
      fields: [
        {
          label: 'Post schedule',
          value: postScheduleReviewValue(postsEnabled, (eventData.eventPosts || []).length, scheduleChips.length),
        },
      ],
      warning: postsEnabled && (eventData.eventPosts || []).length === 0 ? "Posts are on but none are ticked, so nobody gets posted." : undefined,
    },
  ];

  const reviewStep = (
    <div className="px-6 pt-4 h-full overflow-y-auto space-y-4">
      <h3 className="text-surface-light font-semibold text-xl mb-1">Review</h3>
      <ReviewColumns columns={reviewColumns} onEdit={setCurrentStepId} />
    </div>
  );

  // Event name and date are required before advancing past Event Configuration.
  const hasRequiredBasics = !!eventData.name?.trim() && !!eventData.date;

  // A venue with nothing defined in its own equipment list has nothing for
  // this step to offer beyond the "event only" add flow — skip it entirely
  // rather than show an empty tab.
  const steps: WizardStep[] = [
    { id: 'basics', label: 'Event Configuration', component: basicsStep, isComplete: hasRequiredBasics, needsAction: !hasRequiredBasics },
    { id: 'teams', label: 'Staff Assignments', component: teamsSupervisorsStep, isComplete: hasRequiredBasics },
    ...(hasVenueEquipment
      ? [{ id: 'equipment', label: 'Equipment', component: equipmentStep, isComplete: hasRequiredBasics }]
      : []),
    ...(hasVenueVehicles
      ? [{ id: 'vehicles', label: 'Vehicles', component: vehiclesStep, isComplete: hasRequiredBasics }]
      : []),
    { id: 'postschedule', label: 'Post schedule', component: postScheduleStep, isComplete: hasRequiredBasics },
    { id: 'review', label: 'Review', component: reviewStep, isComplete: hasRequiredBasics },
  ];

  const showMapPanel = currentStepId === 'equipment' || currentStepId === 'vehicles' || currentStepId === 'postschedule';
  const showMapColumn = showMapPanel && hasMap;

  const { isFirstStep, isLastStep, goNext, goBack } = getStepNavigation(STEP_ORDER, currentStepId, setCurrentStepId);

  // Whether the user has entered anything in each step yet (Skip until then).
  const stepHasInput: Record<StepId, boolean> = {
    basics: true,
    teams: (eventData.staff ?? []).length > 0 || (eventData.supervisor ?? []).length > 0,
    equipment: eventData.eventEquipment.length > 0,
    vehicles: !!eventData.vehiclesEnabled,
    postschedule: postsEnabled || (eventData.eventPosts ?? []).length > 0,
    review: true,
  };

  const backButton = !isFirstStep && (
    <NavButton kind="back" onPress={goBack}>
      Back
    </NavButton>
  );

  // The last step's primary action creates the event instead of advancing.
  const primaryLabel = primaryStepLabel(isLastStep, stepHasInput[currentStepId as StepId], scheduling ? (isNew ? 'Schedule Event' : 'Save Schedule') : 'Create Event');
  const primaryButton = isLastStep ? (
    <Button size="md" onPress={handleSubmit} isLoading={isSubmitting} className="px-6 bg-accent hover:bg-accent/90 text-surface-light">
      {primaryLabel}
    </Button>
  ) : (
    <NavButton kind="next" onPress={goNext} isDisabled={currentStepId === 'basics' && !hasRequiredBasics}>
      {primaryLabel}
    </NavButton>
  );

  const leftPanelContent = (
    <div className="flex flex-col h-full relative overflow-hidden">
      <div className="flex-1 flex flex-col overflow-hidden pt-2 pb-1">
        <WizardShell
          steps={steps}
          currentStepId={currentStepId}
          onStepChange={setCurrentStepId}
          hideProgress
          className={`flex-1 min-h-0 pl-6 ${showMapColumn ? 'pr-3' : 'pr-6'}`}
        />
      </div>

      {showMapColumn ? (
        <div className="flex pl-6 pr-3 py-2.5 flex-shrink-0">{backButton}</div>
      ) : (
        <div className="flex items-center justify-between px-6 py-2.5 flex-shrink-0">
          <div>{backButton}</div>
          <div>{primaryButton}</div>
        </div>
      )}
    </div>
  );

  const rightPanelContent = (
    <div className="flex flex-col h-full relative pl-3 pr-6 pt-4 pb-2.5 overflow-hidden">
      <div className="flex flex-col gap-2 flex-1 min-h-0">
        {/* Map — this panel only renders when showMapColumn is true, which already
            requires hasMap, so there's no "no map" fallback to render here. Reuses
            the same VenueMapWithPosts marker/icon rendering and pan/zoom behavior
            as the dispatch page's own venue map modal. */}
        <div className="w-full flex flex-col flex-1 min-h-0">
          {currentIsGeo && currentVenueLayer ? (
          <div className="relative w-full flex-1 min-h-0 overflow-hidden rounded-t-sm">
            <GeoLayerMap
              className="absolute inset-0"
              layer={currentVenueLayer}
              extraPins={geoEquipmentPins(currentVenueLayer, (eventData.eventEquipment || []).map((e) => ({ ...e, location: e.defaultLocation })), eventVehicles(eventData), equipmentFocus.name)}
              selectedPostName={postFocus.name}
            />
          </div>
          ) : (
          <div className="relative w-full flex-1 min-h-0 overflow-hidden rounded-t-sm" style={MAP_CHECKER_BG}>
            <VenueMapWithPosts
              layers={eventData.venue?.layers || []}
              currentLayer={currentLayer}
              staff={eventData.staff || []}
              equipment={(eventData.eventEquipment || []).map((e) => ({ ...e, location: e.defaultLocation }))}
              vehicles={eventVehicles(eventData)}
              teamTimers={{}}
              selectedPostName={postFocus.name}
              selectedEquipmentName={equipmentFocus.name}
              calls={eventData.calls || []}
              clinics={eventData.clinics || []}
              scale={scale}
              position={position}
              isPanning={isPanning}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onWheel={handleWheel}
              imgRef={imgRef}
              imageRadiusClassName="rounded-none"
            />

            <MapZoomControls
              onZoomIn={() => zoomIn(0.25)}
              onZoomOut={() => zoomOut(0.25)}
              onReset={resetZoom}
              buttonClassName="bg-surface-deepest/90 backdrop-blur"
              resetButtonClassName="bg-surface-deepest/90 backdrop-blur"
            />
          </div>
          )}

          {/* Bottom Control Bar — merges flush with the map above: square where
              they meet, sharp radius only at the map's top and this bar's bottom. */}
          <Card
            radius="none"
            className="rounded-b-sm bg-default/40 w-full px-3 py-2 flex-shrink-0"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm text-surface-light">Layer:</span>
                <span className="text-sm font-medium text-surface-light">
                  {eventData.venue?.layers?.[currentLayer]?.name || 'Main Floor'}
                </span>
              </div>
              {eventData.venue?.layers && eventData.venue.layers.length > 1 && (
                <div className="flex items-center gap-2">
                  <Button
                    isIconOnly
                    size="sm"
                    radius="full"
                    variant="flat"
                    onPress={() => setCurrentLayer(prev => Math.max(0, prev - 1))}
                    isDisabled={currentLayer === 0}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <span className="text-xs text-surface-light">
                    {currentLayer + 1} / {eventData.venue.layers.length}
                  </span>
                  <Button
                    isIconOnly
                    size="sm"
                    radius="full"
                    variant="flat"
                    onPress={() => setCurrentLayer(prev => Math.min((eventData.venue?.layers?.length || 1) - 1, prev + 1))}
                    isDisabled={currentLayer === (eventData.venue?.layers?.length || 1) - 1}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>

      <div className="flex justify-end pt-2.5 flex-shrink-0">{primaryButton}</div>
    </div>
  );

  if (isPhone) return <SetupOnComputer kind="event" />;

  return (
    <main className="relative bg-surface-deepest text-surface-light h-[calc(100dvh-3.5rem)] overflow-hidden leading-none">
      <div className="relative z-10 max-w-[1360px] mx-auto h-full overflow-hidden flex flex-col">
        <div className="px-6 pt-4 flex-shrink-0">
          <StepProgress steps={steps} currentStepId={currentStepId} onStepChange={setCurrentStepId} />
        </div>
        <div className="flex-1 min-h-0 overflow-hidden">
          <div className="flex h-full overflow-hidden">
            {showMapColumn ? (
              <>
                <div className="w-1/2 h-full flex-shrink-0 overflow-hidden">
                  {leftPanelContent}
                </div>
                <div className="w-1/2 h-full flex-shrink-0 overflow-hidden">
                  {rightPanelContent}
                </div>
              </>
            ) : (
              <div className="w-full h-full overflow-hidden">
                {leftPanelContent}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modals */}
      <AddTeamModal
        isOpen={isTeamModalOpen}
        onClose={() => {
          setIsTeamModalOpen(false);
          setEditingTeamIndex(null);
        }}
        mode={editingTeamIndex !== null ? 'edit' : 'create'}
        titleOverride={editingTeamIndex !== null ? 'Edit Team' : 'Add New Team'}
        submitLabelOverride={editingTeamIndex !== null ? 'Save Changes' : undefined}
        existingTeamNames={(eventData.staff || [])
          .map(s => s.team)
          .filter((_, i) => i !== editingTeamIndex)}
        initialTeam={editingTeamIndex !== null ? teamDraftFromStaff((eventData.staff || [])[editingTeamIndex]) : undefined}
        onSave={(team) => handleSaveTeam(team, editingTeamIndex)}
        roles={certifications.map(name => ({ name, fullName: name }))}
        roster={roster}
      />

      <AddSupervisorModal
        isOpen={isSupervisorModalOpen}
        onClose={() => setIsSupervisorModalOpen(false)}
        mode="create"
        onSubmit={handleAddSamUnit}
        titleOverride="Add New Supervisor"
        teamName={samName}
        setTeamName={setSamName}
        existingNames={(eventData.supervisor || []).map((s) => s.team)}
        memberName={samMemberName}
        setMemberName={setSamMemberName}
        memberCert={samCert}
        setMemberCert={setSamCert}
        roles={certifications.map(name => ({ name, fullName: name }))}
        roster={roster}
      />

      <BulkImportModal
        isOpen={bulkImportMode !== null}
        onClose={() => setBulkImportMode(null)}
        mode={bulkImportMode || 'team'}
        roles={certifications.map(name => ({ name, fullName: name }))}
        existingTeamNames={
          bulkImportMode === 'supervisor'
            ? (eventData.supervisor || []).map(s => s.team)
            : (eventData.staff || []).map(s => s.team)
        }
        onImport={handleBulkImport}
      />
    </main>
  );
}
