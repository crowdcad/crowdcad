'use client';
import { useEffect, useMemo, useState, useRef, useCallback, use } from 'react';
import PostingScheduleModal from '@/components/modals/event/postingschedulemodal';
import VenueMapTab, { type TeamFocusRequest, type SupervisorFocusRequest, type EquipmentFocusRequest } from '@/components/dispatch/venuemaptab';
import type { MapOverlay } from '@/components/modals/event/venuemapmodal';
import EventSummaryModal from '@/components/modals/event/eventsummarymodal';
import QuickCallModal from "@/components/modals/event/quickcallmodal";
import ClinicWalkupModal from "@/components/dispatch/clinicwalkupmodal";
import AddTeamModal, { TeamDraft } from "@/components/modals/event/addteammodal";
import AddSupervisorModal from "@/components/modals/event/addsupervisormodal";
import AddEquipmentModal from "@/components/modals/event/addequipmentmodal";
import EndEventModal from "@/components/modals/event/endeventmodal";
import TransportUnitModal from "@/components/modals/event/transportunitmodal";
import React from 'react';
import { auditLog, authService, dbService, ServiceError } from '@/lib/services';
import { applyPatch, diffEvent, orphanedOps, type PatchOp } from '@/lib/offline/eventPatch';
import { isConnectionError, isTooLarge, refusalReason, withPending, type RefusedChange } from '@/lib/offline/dispatchOutbox';
import { withSendLock } from '@/lib/offline/sendLock';
import { useDispatchOutbox } from '@/hooks/useDispatchOutbox';
import BoardStatus from '@/components/dispatch/boardstatus';
import { useConnection } from '@/hooks/useConnection';
import { useSavedCopy } from '@/hooks/useSavedCopy';
import { answerWait } from '@/lib/offline/connection';
import { createSaveOrder, saveWithin } from '@/lib/offline/saveOrder';
import { loadSavedEvent } from '@/lib/offline/savedEvents';
import { alertsMuted, emit, endPatch, eventDataStores, freshenSnapshot, isPracticeEvent, useDispatchContributions, type DispatchHost } from '@/extensions';
import { DispatchExtrasProvider, mergeDispatch } from '@/extensions/dispatch';
import { PostAssignment, Event, Staff, Supervisor, Call, EquipmentStatus, CallLogEntry, TeamLogEntry, EquipmentItem, EventEquipment, Clinic, Layer, DispatchZone } from '@/app/types';
import { toast, Slide, ToastContainer } from 'react-toastify';
import { useRouter } from 'next/navigation';
import isEqual from 'lodash.isequal';
import { useAuth } from '@/hooks/useauth';
import { useAdmin } from '@/hooks/useAdmin';
import { useEventSize } from '@/hooks/useEventSize';
import { useCertifications } from '@/hooks/useCertifications';
import { useLiteMode } from '@/lib/LiteContext';
import { Map as MapIcon, Users, BriefcaseMedical, HousePlus } from "@/components/ui/icons";
import CrowdcadRadioIcon from "@/components/ui/crowdcad-radio-icon";
import DispatchMotionCell from '@/components/dispatch/motioncell';
import { useIsMobile } from '@/hooks/use-mobile';
import { CallTrackingTable } from '@/components/dispatch/calltracking';
import ClinicTrackingTable, { clinicEmptyText } from '@/components/dispatch/clinictracking';
import CallTrackingCard from '@/components/dispatch/calltrackingcard';
import ClinicTrackingCard from '@/components/dispatch/clinictrackingcard';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable"
import DebugModal from '@/components/modals/debugmodal';
import { ShieldAlert } from '@/components/ui/icons';
import { Select, SelectItem, Tabs, Tab, Button, Tooltip } from "@heroui/react"
import AvailabilitySurgeStrip from '@/components/dispatch/availabilitysurgestrip';
import { TrackingEmpty, isRowToggleClick } from '@/components/dispatch/trackingtablebase';
import EventLog, { EventLogFilterButton } from '@/components/dispatch/eventlog';
import { ALL_EVENT_LOG, type EventLogFilter } from '@/lib/eventLog';
import SurgeToggleButton from '@/components/dispatch/surgetogglebutton';
import PanelTab from '@/components/dispatch/paneltab';
import DuplicateCallModal from '@/components/modals/event/duplicatecallmodal';
import { CallSortButton, CallZoneFilterButton, TeamActionButtonGroup, type LeftPanelTab } from '@/components/dispatch/dispatchcontrols';
import { TeamList, SupervisorList, EquipmentList, VehicleList, type TeamListProps, type SupervisorListProps, type EquipmentListProps, type VehicleListProps } from '@/components/dispatch/leftpanellists';
import { eventVehicles, setEquipmentVehicle } from '@/lib/vehicles';
import { TrackingInsightsRow } from '@/components/dispatch/trackinginsights';
import { getTeamAvailabilitySummary, getSurgeLimitPercent, isSurging, getPendingTransportSurgeThreshold, getUnassignedCallSurgeSeconds, countPendingTransport } from '@/lib/teamAvailability';
import LoadingScreen from '@/components/ui/loading-screen';
import { normalizeLiteDraftToEvent, removeUndefinedDeep, toLiteDraftFromEvent } from '@/lib/liteEventAdapters';
import { getRowStatusClass } from '@/lib/statusColors';
import { syncClinicsFromVenue, getEventClinics, isCallResolved, isClinicCallResolved, RESOLVED_CALL_STATUSES } from '@/lib/clinics';
import { syncDispatchZonesFromVenue, getEventDispatchZones, getCallZoneIds, getEventVenueLayers } from '@/lib/zones';
import { sortActiveCalls, sortResolvedCalls, type CallSortMode } from '@/lib/callSort';
import { useDispatchVocabulary } from '@/hooks/useDispatchVocabulary';
import { DispatchVocabularyProvider } from '@/lib/dispatchVocabulary/context';
import { isEventAutoEnded, isEventEnded, resumeLogEntry } from '@/lib/eventStatus';
import { buildLogSummaryCsv } from '@/lib/csvFormat';
import { downloadTextFile } from '@/lib/downloadFile';
import { formatAgeSex, parseAgeSex } from '@/lib/ageSex';
import { getActivePostingTime, hasPostingSchedule } from '@/lib/postingTimes';
import FillToTabBar from '@/components/dispatch/filltotabbar';
import { keepTrackedLocations } from '@/lib/teamLocationGuard';
import { arrivalKey, arrivalQuestion, equipmentArrivals, type EquipmentArrival } from '@/lib/equipmentArrivals';
import {
  custodyOf,
  findUnit,
  EQUIPMENT_RUN_STATUSES,
  fleetOf,
  materializeEventEquipment as materializeEquipment,
  moveEquipment,
  pickUpEquipment,
  returnAllFromUnit,
  returnEquipment,
  RETRIEVING_EQ,
  RETURNING_EQ,
  stagingLocation as stagingLocationOf,
  unitHolder,
  withCustody,
  type Fleet,
  type CustodyActor,
  changedFleet,
} from '@/lib/equipmentCustody';
import { trackedUnitNames, type UnitTracking } from '@/lib/unitTracking';
import { FOCUS_PARAM, focusSearch, parseFocus, type FocusPane } from '@/lib/dispatchFocus';
import FocusControls from '@/components/dispatch/focuscontrols';
import { stampStatusSince, deriveStatusSinceFromLogs } from '@/lib/teamStatusSince';
import { newTeamId } from '@/lib/teamId';
import { supervisorMemberString } from '@/lib/teamDraft';
import { isGeoLayer } from '@/lib/geo/layers';
import { isPlacedPost } from '@/lib/geo/positions';
import { hhmmOf } from '@/lib/clock';
import { teamStatusChange } from '@/lib/teamStatusChange';
import { callStatusChange, RESOLVING_STATUSES } from '@/lib/callStatusChange';
import { addTeamToCall, removeTeamFromCall } from '@/lib/callTeams';
import { clinicOutcomeChange, clinicTransport } from '@/lib/clinicOutcome';
import { surgeEnded, surgeStarted } from '@/lib/surge';
import { useConfirmDialog } from '@/components/ui/confirmdialog';
import IdleLock from '@/components/layout/idlelock';
import { NavbarSlotPortal } from '@/components/layout/navbarshared';
import { undoFor, undoPatch, type EventUndo } from '@/lib/eventUndo';
import { useRoster } from '@/hooks/useRoster';
import { recordStaffed } from '@/lib/roster';
import { postName } from '@/lib/standardPosts';

/** Stands in for the event before it loads, so extension packs' hooks run on every render. */
const PLACEHOLDER_EVENT = { staff: [], supervisor: [], calls: [] } as unknown as Event;
/** How long a write may wait for the server before the board keeps it on this computer instead (src/lib/offline). */
const SERVER_WRITE_TIMEOUT_MS = 8000;

type EventUpdate = Partial<Event> | ((current: Event) => Partial<Event>);
interface UpdateOptions {
  bypassEndedCheck?: boolean;
  /** Tracked units whose Location this write may change (a manual edit); see keepTrackedLocations. */
  locationEdits?: string[];
  /** False for a write Ctrl+Z must not undo (the undo itself). */
  undoable?: boolean;
  /** Not the dispatcher's own change: Ctrl+Z still undoes their last one. */
  background?: boolean;
}

interface DispatchRoutePageProps {
  params: Promise<{ eventId: string }>;
}

// function StatusTimer({ since }: { since: number })  {
//   const [elapsed, setElapsed] = React.useState(0);

//   React.useEffect(() => {
//     setElapsed(Math.floor((Date.now() - since) / 1000));
//     const interval = setInterval(() => {
//       setElapsed(Math.floor((Date.now() - since) / 1000));
//     }, 1000);
//     return () => clearInterval(interval);
//   }, [since]);

//   const minutes = Math.floor(elapsed / 60);
//   const seconds = elapsed % 60;
//   return (
//     <span>
//       {minutes.toString().padStart(2, '0')}:{seconds.toString().padStart(2, '0')}
//     </span>
//   );
// }

const LEFT_PANEL_TABS: LeftPanelTab[] = ['teams', 'supervisors', 'equipment', 'vehicles', 'log'];
const LEFT_PANEL_LABELS: Record<LeftPanelTab, string> = { teams: 'Teams', supervisors: 'Supervisors', equipment: 'Equipment', vehicles: 'Vehicles', log: 'Log' };
/** The left panel's tabs: Vehicles only while vehicles are on for the event. */
const leftPanelTabsFor = (event: Pick<Event, 'vehiclesEnabled'> | undefined) => LEFT_PANEL_TABS.filter((tab) => tab !== 'vehicles' || !!event?.vehiclesEnabled);


export default function DispatchPage({ params }: DispatchRoutePageProps) {
  const [event, setEvent] = useState<Event | undefined>(undefined);
  const [postAssignments, setPostAssignments] = useState<PostAssignment>({});
  // Live unit positions on a TAK event, reported by the TAK module's agent (D66).
  const [unitTracking, setUnitTracking] = useState<UnitTracking | null>(null);
  // Units with live tracking right now (a fresh position on a TAK event). Only their Location is
  // tracked; every other unit behaves as on a standard event (D66). A ref so writes read the latest.
  const trackedUnitsRef = useRef<Set<string>>(new Set());
  trackedUnitsRef.current = trackedUnitNames(event?.mapMode, unitTracking);
  // const handleBulkPostAssignment = (newAssignments: PostAssignment) => {
  //   setPostAssignments(newAssignments);
  // };
  const { eventId } = use(params);
  const { isLiteMode: layoutLiteMode, store: liteStore, writeGate, tracking: liteTracking } = useLiteMode();
  const isLiteMode = layoutLiteMode;
  // Cloud events on Firebase let extension packs keep state in their own documents (src/extensions/types.ts, EventDataStore);
  // Lite and PocketBase keep everything on the event.
  const packDocMode = !isLiteMode;
  // Each pack's latest merge function from its live documents (undefined until it reports).
  const packMergesRef = useRef<(((event: Event) => Event) | undefined)[]>([]);
  const withPackDocs = (base: Event) => packMergesRef.current.reduce((e, merge) => (merge ? merge(e) : e), base);
  // The merged extension contributions of the last render, for handlers defined above where they are computed.
  const extrasRef = useRef(mergeDispatch([]));
  const { user: authUser, ready: authReady } = useAuth();
  // The staff roster (admins): suggests member names when adding a team, and counts the event for them.
  const { roster, isAdmin: rosterAdmin } = useRoster();
  const user = isLiteMode ? null : authUser;
  const ready = isLiteMode ? true : authReady;
  const { isAdmin: isOrgAdmin } = useAdmin();
  // How close the event is to the most it can hold (admins only).
  const { size: storedSize, measure: measureEvent } = useEventSize(isOrgAdmin && !isLiteMode);
  const { activePreset: dispatchVocabularyPreset } = useDispatchVocabulary();
  const vocabularyTerms = dispatchVocabularyPreset.terms;
  const t = useCallback((key: string) => vocabularyTerms[key] ?? key, [vocabularyTerms]);
  const router = useRouter();

  // Training: a scripted position feed stands in for the TAK agent on a Lite event.
  useEffect(() => {
    if (!isLiteMode || !liteTracking) return;
    return liteTracking.subscribe(setUnitTracking);
  }, [isLiteMode, liteTracking]);

  const wasSurgingRef = useRef(false);
  useEffect(() => {
    if (!event) return;
    const summary = getTeamAvailabilitySummary(event);
    if (summary.total === 0) {
      wasSurgingRef.current = false;
      return;
    }
    const surging = isSurging(summary.percentOnCalls, getSurgeLimitPercent(event));
    if (surging && !wasSurgingRef.current) {
      toast.warning(`${t('Surge limit reached')} (${summary.percentOnCalls}%)`, {
        position: 'top-right',
        autoClose: 10000,
        closeOnClick: true,
        pauseOnHover: true,
        draggable: true,
        transition: Slide,
      });
    }
    wasSurgingRef.current = surging;
  }, [event, t]);

  // Shared by the surge toast below and the surge auto-activation effect
  // further down — both compare it against the same configurable threshold.
  const pendingTransportCount = useMemo(() => (event ? countPendingTransport(event) : 0), [event]);

  const wasPendingTransportSurgingRef = useRef(false);
  useEffect(() => {
    if (!event) return;
    const surging = pendingTransportCount >= getPendingTransportSurgeThreshold(event);
    if (surging && !wasPendingTransportSurgingRef.current) {
      toast.warning(`${t('Surge alert: multiple clinic calls pending transport')} (${pendingTransportCount})`, {
        position: 'top-right',
        autoClose: 10000,
        closeOnClick: true,
        pauseOnHover: true,
        draggable: true,
        transition: Slide,
      });
    }
    wasPendingTransportSurgingRef.current = surging;
  }, [event, pendingTransportCount, t]);

  // Pending-call alarm: fires once per call, the moment it's been sitting
  // Pending (no assigned team) for 1+ minute. Unlike the surge-percent
  // effect above, nothing about a Pending call's own data changes while
  // it waits, so this has to poll wall-clock time rather than react to
  // `event` updates — an eventRef keeps the interval reading fresh data
  // without needing to be torn down and recreated on every event change.
  const eventRef = useRef(event);
  eventRef.current = event;

  // Offline (src/lib/offline): changes made while the server can't be reached wait in this browser, are shown on
  // the board at once, and go out oldest first when it can be reached again. Cloud events only: Lite is local.
  // Changes another tab made on this computer show here at once too.
  const outbox = useDispatchOutbox(eventId, !isLiteMode, (added) => {
    const current = eventRef.current;
    if (!current) return;
    const next = withPending(current, added);
    eventRef.current = next;
    setEvent(next);
    setPostAssignments(next.postAssignments || {});
  });
  const { itemsRef: outboxRef, add: addWaiting, sync: syncOutbox, remove: removeSent, refuse: refuseChange, discardRefused } = outbox;
  /** The event as the server last sent it, to take a refused change back off the board. */
  const serverEventRef = useRef<Event | undefined>(undefined);
  const { connected, since: lostAt, report: reportConnection } = useConnection(!isLiteMode);
  // The app and this event are kept on this computer, so the board opens again with no connection.
  const mapLayers = useMemo(() => (event ? getEventVenueLayers(event) : []), [event]);
  const mapImages = useMemo(() => mapLayers.flatMap((l) => (l.mapUrl ? [l.mapUrl] : [])), [mapLayers]);
  const { appCopy, imagesSaved, savedAt, openedCopy, keep: keepCopy } = useSavedCopy({ eventId, uid: user?.uid, lite: isLiteMode, connected, images: mapImages });
  /** Showing the saved copy: the server hasn't answered since the board opened. */
  const [fromCopy, setFromCopy] = useState(false);
  /** Nothing saved here, and no answer. */
  const [noCopy, setNoCopy] = useState(false);
  /** The session ran out while changes were waiting: they can't go until someone signs in again. */
  const [signInToSend, setSignInToSend] = useState(false);
  const toastedPendingCallIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const interval = setInterval(() => {
      const currentEvent = eventRef.current;
      if (!currentEvent) return;
      const alarmMs = getUnassignedCallSurgeSeconds(currentEvent) * 1000;
      const stillPendingIds = new Set(
        (currentEvent.calls || []).filter(c => c.status === 'Pending').map(c => c.id)
      );
      // Drop toasted ids for calls no longer Pending, so a call that goes
      // Pending again later (e.g. its only team is removed) can re-alarm.
      for (const id of toastedPendingCallIdsRef.current) {
        if (!stillPendingIds.has(id)) toastedPendingCallIdsRef.current.delete(id);
      }
      for (const call of currentEvent.calls || []) {
        if (call.status !== 'Pending') continue;
        if (toastedPendingCallIdsRef.current.has(call.id)) continue;
        const createdAt = call.log?.[0]?.timestamp;
        if (!createdAt || Date.now() - createdAt < alarmMs) continue;

        toastedPendingCallIdsRef.current.add(call.id);
        const minutes = Math.floor(alarmMs / 60000);
        const seconds = Math.round((alarmMs % 60000) / 1000);
        const durationLabel = `${minutes}:${String(seconds).padStart(2, '0')}`;
        toast.warning(
          <div>
            <div>{`${t('Call')} #${call.order}: ${t('Call pending')} ${durationLabel}`}</div>
            <div>{t('surge alert activated')}</div>
          </div>,
          {
            position: 'top-right',
            autoClose: 10000,
            closeOnClick: true,
            pauseOnHover: true,
            draggable: true,
            transition: Slide,
          }
        );
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [t]);

  const [openCallId, setOpenCallId] = useState<string | null>(null);
  const [openClinicCallId, setOpenClinicCallId] = useState<string | null>(null);
  const [, setTeamToAdd] = useState<{ [callId: string]: string }>({});
  // const [addMenuType, setAddMenuType] = useState<{ [callId: string]: 'main' | 'team' | 'supervisor' | 'equipment' }>({});
  const [showQuickCallForm, setShowQuickCallForm] = useState(false);
  const quickCallRef = useRef<HTMLFormElement>(null);
  const [showAddTeamModal, setShowAddTeamModal] = useState(false);
  const [showEditTeamModal, setShowEditTeamModal] = useState(false);
  const [showAddEquipmentModal, setShowAddEquipmentModal] = useState(false);
  const [quickCall, setQuickCall] = useState<{
    location: string;
    source: string;
    age: string;
    gender: string;
    chiefComplaint: string;
    assignedTeam: string;
    locationPoint?: { lat: number; lng: number };
    locationSuggested?: boolean;
  }>({
    location: '',
    source: '',
    age: '',
    gender: '',
    chiefComplaint: '',
    assignedTeam: '',
  });

  // Opens the Add Call modal fresh each time — resets any fields left over
  // from a previous open before applying prefill (a map pin/team marker
  // click prefills location or assignedTeam; a plain "Add Call" button
  // passes none).
  const openAddCallModal = (prefill?: Partial<typeof quickCall>) => {
    setQuickCall({
      location: '',
      source: '',
      age: '',
      gender: '',
      chiefComplaint: '',
      assignedTeam: '',
      ...prefill,
    });
    setShowQuickCallForm(true);
  };
  const [clinicCall, setClinicCall] = useState({
    age: '',
    gender: '',
    chiefComplaint: '',
  });
  const [teamName, setTeamName] = useState('');
  const [memberName, setMemberName] = useState('');
  const [memberCert, setMemberCert] = useState('');
  const [editTeamOriginalName, setEditTeamOriginalName] = useState<string | null>(null);
  const { certifications: LICENSES } = useCertifications();
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    callId: string;
  } | null>(null);
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [selectedDuplicateCallId, setSelectedDuplicateCallId] = useState<string | null>(null);
  type EditableCallField = keyof Call | 'ageSex';

  const [editingCell, setEditingCell] = useState<{ callId: string; field: EditableCallField } | null>(null);
  const [editValue, setEditValue] = useState<string>("");

  const [showResolvedClinicCalls, setShowResolvedClinicCalls] = useState(false);
  
  const [showAddSupervisorModal, setShowAddSupervisorModal] = useState(false);
  const [showEditSupervisorModal, setShowEditSupervisorModal] = useState(false);
  const [editSupervisorOriginalName, setEditSupervisorOriginalName] = useState<string | null>(null);
  const [showQuickClinicCallForm, setShowQuickClinicCallForm] = useState(false);
  const [showDebugModal, setShowDebugModal] = useState(false);

  const [showTransportUnitModal, setShowTransportUnitModal] = useState(false);
  const [transportUnitCallId, setTransportUnitCallId] = useState<string | null>(null);
  const [transportUnitValue, setTransportUnitValue] = useState('');

  // Call-side "Transferred to ambulance" (Rolled from Scene) unit-number
  // prompt — same modal component as the clinic one above, separate state
  // since it also needs to remember which team on the call is transferring.
  const [showCallTransportUnitModal, setShowCallTransportUnitModal] = useState(false);
  const [callTransportUnitCallId, setCallTransportUnitCallId] = useState<string | null>(null);
  const [callTransportUnitTeam, setCallTransportUnitTeam] = useState<string | null>(null);
  const [callTransportUnitValue, setCallTransportUnitValue] = useState('');

  const openCallTransportUnitModal = useCallback((callId: string, team: string) => {
    setCallTransportUnitCallId(callId);
    setCallTransportUnitTeam(team);
    setCallTransportUnitValue('');
    setShowCallTransportUnitModal(true);
  }, []);
  
  // Configure admin emails here or load from environment / Firestore for your deployment.
  const ADMIN_EMAILS: string[] = [];
  const isAdmin = user?.email && ADMIN_EMAILS.includes(user.email);

  const isTimeSlotActive = (timeSlot: string, allTimes: string[]) => {
    const now = new Date();
    const currentHHMM = now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');
    const sortedTimes = [...allTimes].sort();
    const index = sortedTimes.indexOf(timeSlot);
    if (index === -1) return false;
    
    const nextTime = sortedTimes[index + 1];
    return currentHHMM >= timeSlot && (!nextTime || currentHHMM < nextTime);
  };

  // Ctrl+Z (src/lib/eventUndo.ts): the last write the dispatcher made here. Only writes soon after a click or key
  // press count, so a background write (a migration, a timer) never becomes the thing Ctrl+Z undoes.
  const lastUndoRef = useRef<EventUndo | null>(null);
  const lastInputAtRef = useRef(0);
  const saveOrderRef = useRef(createSaveOrder());
  useEffect(() => {
    const mark = () => {
      lastInputAtRef.current = Date.now();
    };
    window.addEventListener('pointerdown', mark, true);
    window.addEventListener('keydown', mark, true);
    return () => {
      window.removeEventListener('pointerdown', mark, true);
      window.removeEventListener('keydown', mark, true);
    };
  }, []);

  /**
   * One write to the server, in a transaction against the latest event. `raw` replays a change made offline as it
   * was (its status times were stamped when it was made). Throws when the write fails or takes too long; returns the
   * Ctrl+Z step.
   */
  const commitToServer = useCallback(async (
    updateInput: EventUpdate,
    options: { bypassEndedCheck?: boolean; locationEdits?: string[]; raw?: boolean } | undefined,
    recordUndo: boolean,
  ): Promise<EventUndo | null> => saveWithin(SERVER_WRITE_TIMEOUT_MS, async (stillWanted) => {
    let undo: EventUndo | null = null;
    await dbService.runTransaction(async (tx) => {
      const snap = await tx.get<Event>('events', eventId);
      if (!snap.exists || !snap.data) throw new Error("Event does not exist");
      // Extension packs' own documents: read in the same transaction and merged in.
      const stores = packDocMode ? eventDataStores() : [];
      const states: unknown[] = [];
      for (const store of stores) states.push(await store.readTx(tx, eventId));
      const currentEvent = stores.reduce((e, store, i) => store.merge(e, states[i]), snap.data as Event);

      if (!options?.bypassEndedCheck && isEventEnded(currentEvent)) {
        throw new Error('EVENT_ENDED');
      }

      const updates = typeof updateInput === 'function' ? updateInput(currentEvent) : updateInput;
      const cleaned = removeUndefinedDeep(
        options?.raw ? updates : stampStatusSince(currentEvent, keepTrackedLocations(currentEvent, updates, trackedUnitsRef.current, options?.locationEdits))
      );
      // Every pack plans (and reads) before any pack writes; the rest goes to the event document.
      let rest: Partial<Event> = cleaned;
      const writes: (() => void)[] = [];
      for (let i = 0; i < stores.length; i++) {
        const plan = await stores[i].planTx(tx, eventId, currentEvent, rest, states[i]);
        rest = plan.rest;
        writes.push(plan.write);
      }
      stillWanted();
      for (const write of writes) write();
      if (Object.keys(rest).length) tx.update('events', eventId, rest);
      undo = recordUndo ? undoFor(currentEvent, cleaned) : null;
    });
    return undo;
  }), [packDocMode, eventId]);

  /** Makes a change on this computer only, to send when the server can be reached (src/lib/offline). */
  const queueOffline = useCallback((
    updateInput: EventUpdate,
    options: { bypassEndedCheck?: boolean; locationEdits?: string[]; undoable?: boolean } | undefined,
    recordUndo: boolean,
  ) => {
    const current = eventRef.current;
    if (!eventId || !current) {
      toast.error("Failed to save changes. Please try again.");
      return;
    }
    if (!options?.bypassEndedCheck && isEventEnded(current)) {
      toast.error(t("This event has ended. That change wasn't saved."));
      return;
    }
    const updates = typeof updateInput === 'function' ? updateInput(current) : updateInput;
    const cleaned = removeUndefinedDeep(stampStatusSince(current, keepTrackedLocations(current, updates, trackedUnitsRef.current, options?.locationEdits)));
    const next = { ...current, ...cleaned } as Event;
    const ops = diffEvent(current, next);
    if (!ops.length) return;
    addWaiting(ops);
    // The ref first: a second change before the next render builds on this one.
    eventRef.current = next;
    setEvent(next);
    setPostAssignments(next.postAssignments || {});
    if (recordUndo) lastUndoRef.current = undoFor(current, cleaned);
    else if (options?.undoable === false) lastUndoRef.current = null;
  }, [eventId, addWaiting, t]);

  /** Sends waiting changes, oldest first, stopping at the first that can't reach the server. */
  const flushingRef = useRef(false);
  const flushOutbox = useCallback(async () => {
    if (flushingRef.current || !eventId || isLiteMode || !outboxRef.current.length) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    // Sent without a session, every change would come back refused. They wait for the sign-in instead.
    const signedIn = !!authService.currentUser;
    setSignInToSend(!signedIn);
    if (!signedIn) return;
    flushingRef.current = true;
    let refused = false;
    try {
      await withSendLock(eventId, async () => {
        syncOutbox();
        while (outboxRef.current.length) {
          const item = outboxRef.current[0];
          try {
            // Applied to the event as it is now; sending it twice (a lost reply) changes nothing more.
            let orphaned: PatchOp[] = [];
            await commitToServer((server) => {
              orphaned = orphanedOps(server, item.ops);
              return applyPatch(server, item.ops);
            }, { bypassEndedCheck: true, raw: true }, false);
            if (orphaned.length) refuseChange(item, 'Someone deleted it before this change was sent.', orphaned);
            reportConnection(true);
          } catch (error) {
            if (isConnectionError(error)) return reportConnection(false);
            if (error instanceof ServiceError && error.code === 'unauthenticated') {
              setSignInToSend(true);
              return;
            }
            console.error('A change made offline was refused:', error);
            refuseChange(item, refusalReason(error));
            refused = true;
          }
          removeSent(item.id);
          syncOutbox();
        }
      });
    } finally {
      flushingRef.current = false;
      const server = serverEventRef.current;
      if (refused && server) {
        const next = withPending(server, outboxRef.current);
        eventRef.current = next;
        setEvent(next);
        setPostAssignments(next.postAssignments || {});
      }
    }
  }, [eventId, isLiteMode, commitToServer, outboxRef, syncOutbox, removeSent, refuseChange, reportConnection]);
  // updateEvent nudges a flush without depending on it.
  const flushOutboxRef = useRef(flushOutbox);
  flushOutboxRef.current = flushOutbox;
  useEffect(() => {
    if (isLiteMode) return;
    const flush = () => void flushOutboxRef.current();
    flush();
    window.addEventListener('online', flush);
    const id = setInterval(() => {
      if (outboxRef.current.length) flush();
    }, 5000);
    return () => {
      window.removeEventListener('online', flush);
      clearInterval(id);
    };
  }, [isLiteMode, eventId, outboxRef]);

  /** Puts a refused change back on the board and in line to be sent. */
  const retryRefused = useCallback((change: RefusedChange) => {
    const current = eventRef.current;
    if (!current) return;
    addWaiting(change.ops);
    discardRefused(change.id);
    const next = withPending(current, [change]);
    eventRef.current = next;
    setEvent(next);
    setPostAssignments(next.postAssignments || {});
    void flushOutboxRef.current();
  }, [addWaiting, discardRefused]);

  const saveUpdate = useCallback(async (updateInput: EventUpdate, options: UpdateOptions | undefined, recordUndo: boolean) => {
    if (!eventId) return;

    if (isLiteMode) {
      try {
        const currentDraft = await liteStore.get(eventId);
        if (!currentDraft) {
          throw new Error('Lite event not found');
        }

        const currentEvent = normalizeLiteDraftToEvent(currentDraft);

        if (!options?.bypassEndedCheck && isEventEnded(currentEvent)) {
          toast.error(t("This event has ended. That change wasn't saved."));
          return;
        }

        const updates = stampStatusSince(
          currentEvent,
          keepTrackedLocations(currentEvent, typeof updateInput === 'function' ? updateInput(currentEvent) : updateInput, trackedUnitsRef.current, options?.locationEdits)
        );

        const nextEvent = {
          ...currentEvent,
          ...removeUndefinedDeep(updates),
        } as Event;

        // Training: a locked step can turn the write away (src/training/gate.ts); the board stays as it was.
        if (writeGate && !writeGate(currentEvent, nextEvent)) {
          setEvent((prev) => (prev ? { ...prev } : prev));
          return;
        }

        const nextDraft = toLiteDraftFromEvent(nextEvent, currentDraft);
        await liteStore.save(nextDraft);
        if (recordUndo) lastUndoRef.current = undoFor(currentEvent, updates);
        else if (options?.undoable === false) lastUndoRef.current = null;

        setEvent(nextEvent);
        setPostAssignments(nextEvent.postAssignments || {});
      } catch (error) {
        console.error('Local update failed:', error);
        toast.error('Failed to save local changes. Please try again.');
      }
      return;
    }

    // Waiting changes go first, so this one queues behind them; with no connection at all, don't wait to find out.
    if (outboxRef.current.length || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      queueOffline(updateInput, options, recordUndo);
      void flushOutboxRef.current();
      return;
    }

    try {
      const undo = await commitToServer(updateInput, options, recordUndo);
      if (recordUndo) lastUndoRef.current = undo;
      else if (options?.undoable === false) lastUndoRef.current = null;
    } catch (error) {
      if (error instanceof Error && error.message === 'EVENT_ENDED') {
        // The board's overlay catches up within 30 seconds; until then, say so rather than drop the change unseen.
        toast.error(t("This event has ended. That change wasn't saved."));
        return;
      }
      if (isConnectionError(error)) {
        reportConnection(false);
        queueOffline(updateInput, options, recordUndo);
        return;
      }
      if (isTooLarge(error) && !options?.background) {
        // The event is full: sent again as a change of its own, it's refused again and kept under Status with what was typed.
        queueOffline(updateInput, options, false);
        void flushOutboxRef.current();
        return;
      }
      console.error("Update failed:", error);
      toast.error("Failed to save changes. Please try again.");
    }
  }, [eventId, isLiteMode, liteStore, writeGate, t, commitToServer, queueOffline, outboxRef, reportConnection]);

  /** Saves a change to the board, after the ones made before it. */
  const updateEvent = useCallback((updateInput: EventUpdate, options?: UpdateOptions) => {
    // Asked now: by its turn, the click behind it may be a while ago.
    const recordUndo = options?.undoable !== false && !options?.background && Date.now() - lastInputAtRef.current < 10_000;
    return saveOrderRef.current.run(() => saveUpdate(updateInput, options, recordUndo));
  }, [saveUpdate]);

  const [logFilter, setLogFilter] = useState<EventLogFilter>(ALL_EVENT_LOG);

  const handlePostAssignment = useCallback(async (time: string, post: string, team: string) => {
    await updateEvent((currentEvent) => {
      const assignments = { ...(currentEvent.postAssignments || {}) };
      if (!assignments[time]) assignments[time] = {};

      Object.keys(assignments[time]).forEach(p => {
        if (assignments[time][p] === team) {
          delete assignments[time][p];
        }
      });

      if (team) {
        assignments[time][post] = team;
      } else {
        delete assignments[time][post];
      }

      let updatedStaff = currentEvent.staff;
      const isActive = isTimeSlotActive(time, currentEvent.postingTimes || []);
      
      if (isActive && updatedStaff) {
        updatedStaff = updatedStaff.map(s => {
          if (s.team !== team) return s;

          const newHomeBase = post || 'Roaming';
          const shouldMoveLocation = s.status === 'Available';

          if (!shouldMoveLocation || newHomeBase === s.location) {
            return { ...s, originalPost: newHomeBase };
          }

          const now = new Date();
          const hhmm = hhmmOf(now);
          return {
            ...s,
            originalPost: newHomeBase,
            location: newHomeBase,
            log: [...(s.log || []), { timestamp: now.getTime(), message: `${hhmm} - Post changed to ${newHomeBase}` }],
          };
        });
      }

      return {
        postAssignments: assignments,
        staff: updatedStaff
      };
    });
  }, [updateEvent]);

  const handleBulkPostAssignment = useCallback(async (newAssignments: PostAssignment) => {
    await updateEvent((currentEvent) => {
      const finalAssignments = { ...(currentEvent.postAssignments || {}), ...newAssignments };
      
      let updatedStaff = currentEvent.staff || [];
      const times = currentEvent.postingTimes || [];

      const activeTimeSlot = times.find(t => isTimeSlotActive(t, times));
      
      if (activeTimeSlot && newAssignments[activeTimeSlot]) {
        const activeAssignments = finalAssignments[activeTimeSlot];
        
        updatedStaff = updatedStaff.map(s => {
          const assignedPost = Object.keys(activeAssignments).find(
            key => activeAssignments[key] === s.team
          );

          const newHomeBase = assignedPost || 'Roaming';
          const shouldMoveLocation = s.status === 'Available';
          if (s.originalPost === newHomeBase) return s;

          if (!shouldMoveLocation || newHomeBase === s.location) {
            return { ...s, originalPost: newHomeBase };
          }

          const now = new Date();
          const hhmm = hhmmOf(now);
          return {
            ...s,
            originalPost: newHomeBase,
            location: newHomeBase,
            log: [...(s.log || []), { timestamp: now.getTime(), message: `${hhmm} - Post changed to ${newHomeBase}` }],
          };
        });
      }

      return {
        postAssignments: finalAssignments,
        staff: updatedStaff
      };
    });
  }, [updateEvent]);

  const handleClearAllPostAssignments = useCallback(async () => {
    if (!confirm('Are you sure you want to clear all assignments?')) return;
    
    await updateEvent((currentEvent) => {
      const emptyAssignments: PostAssignment = {};
      
      const now = new Date();
      const hhmm = hhmmOf(now);
      const updatedStaff = (currentEvent.staff || []).map(s => {
        if (s.status !== 'Available' || s.location === 'Roaming') {
          return { ...s, originalPost: 'Roaming' };
        }
        return {
          ...s,
          originalPost: 'Roaming',
          location: 'Roaming',
          log: [...(s.log || []), { timestamp: now.getTime(), message: `${hhmm} - Post changed to Roaming` }],
        };
      });

      return {
        postAssignments: emptyAssignments,
        staff: updatedStaff
      };
    });
  }, [updateEvent]);

  const handleUpdatePostingTime = useCallback(async (originalTime: string, newTime: string) => {
    if (originalTime === newTime) return;

    await updateEvent((currentEvent) => {
      const times = currentEvent.postingTimes || [];
      if (times.includes(newTime)) {
         throw new Error("Time slot already exists");
      }
      const newTimes = times.map(t => t === originalTime ? newTime : t);

      const assignments = { ...(currentEvent.postAssignments || {}) };
      if (assignments[originalTime]) {
        assignments[newTime] = assignments[originalTime];
        delete assignments[originalTime];
      }

      return {
        postingTimes: newTimes,
        postAssignments: assignments
      };
    });
  }, [updateEvent]);

  // --- Admin Action Handlers ---

  const handlePopulateTestData = useCallback(async () => {
    if (!event) return;
    const now = Date.now();
    const testTeams: Staff[] = [
      { id: newTeamId(), team: 'Alpha', members: ['Test User [EMT]'], status: 'Available', location: 'Roaming', log: [{ timestamp: now, message: 'Test data populated' }], originalPost: 'Roaming' },
      { id: newTeamId(), team: 'Bravo', members: ['Test User [Paramedic]'], status: 'Available', location: 'Roaming', log: [{ timestamp: now, message: 'Test data populated' }], originalPost: 'Roaming' },
      { id: newTeamId(), team: 'Charlie', members: ['Test User [RN]'], status: 'Available', location: 'Roaming', log: [{ timestamp: now, message: 'Test data populated' }], originalPost: 'Roaming' }
    ];
    
    const currentTeamNames = new Set((event.staff || []).map(s => s.team));
    const teamsToAdd = testTeams.filter(t => !currentTeamNames.has(t.team));
    
    if (teamsToAdd.length === 0) {
      toast.info("Test teams (Alpha, Bravo, Charlie) already exist.");
      return;
    }

    await updateEvent({ staff: [...(event.staff || []), ...teamsToAdd] });
    toast.success(`Added ${teamsToAdd.length} test teams.`);
  }, [event, updateEvent]);

  const handleResetAllStatuses = useCallback(async () => {
    if (!event) return;
    const now = Date.now();
    const hhmm = new Date().getHours().toString().padStart(2, '0') + new Date().getMinutes().toString().padStart(2, '0');
    
    const updatedStaff = (event.staff || []).map(s => ({
      ...s,
      status: 'Available',
      location: 'Roaming',
      log: [...(s.log || []), { timestamp: now, message: `${hhmm} - Admin Reset: Status set to Available` }]
    }));

    await updateEvent({ staff: updatedStaff });
    toast.success("All staff statuses reset to Available/Roaming.");
  }, [event, updateEvent]);

  const handleNuclearClear = useCallback(async () => {
    if (!event) return;
    if (!window.confirm("WARNING: This will delete ALL calls and reset ALL logs. Staff will be kept but history wiped. Continue?")) return;

    const now = Date.now();
    const updatedStaff = (event.staff || []).map(s => ({
      ...s,
      log: [{ timestamp: now, message: 'System logs cleared by Admin' }],
      status: 'Available',
      location: 'Roaming'
    }));
    
    const updatedSupervisors = (event.supervisor || []).map(s => ({
        ...s,
        log: [{ timestamp: now, message: 'System logs cleared by Admin' }],
        status: 'Available',
        location: 'Roaming'
    }));

    await updateEvent({
      calls: [],
      staff: updatedStaff,
      supervisor: updatedSupervisors
    });
    toast.error("System Nuke Executed: All calls deleted and logs reset.");
  }, [event, updateEvent]);

  function isDuplicateTeamName(teamName: string, existingStaff: Staff[]): boolean {
    if (!teamName || !existingStaff || existingStaff.length === 0) return false;
    
    const normalizedName = teamName.toLowerCase().trim();
    
    console.log('Checking for duplicate team name:', normalizedName);
    console.log('Existing teams:', existingStaff.map(s => s.team.toLowerCase().trim()));
    
    return existingStaff.some(staff => {
      const existingName = staff.team.toLowerCase().trim();
      const isDuplicate = existingName === normalizedName;
      if (isDuplicate) {
        console.log(`Found duplicate: "${existingName}" matches "${normalizedName}"`);
      }
      return isDuplicate;
    });
  }

  const handleAddNewTeam = useCallback(() => {
    setShowAddTeamModal(true);
  }, []);

  const handleAddNewSupervisor = useCallback(() => {
    // Reset only what the 3-field supervisor form needs
    setTeamName('');        // Call Sign
    setMemberName('');      // Supervisor Name (optional)
    setMemberCert('');      // Certification (required)
    setShowAddSupervisorModal(true);
  }, []);

  const handleAddNewEquipment = useCallback(() => {
    setShowAddEquipmentModal(true);
  }, []);



  const handleSaveNewSupervisor = useCallback(async () => {
    if (!event) return false;

    const callSign = teamName.trim();
    const cert = memberCert.trim();
    // name is optional
    const name = memberName.trim();

    if (!callSign) {
      alert('Supervisor Call Sign is required.');
      return false;
    }

    // Prevent duplicate call signs
    if (event.supervisor?.some(s => s.team.toLowerCase().trim() === callSign.toLowerCase())) {
      alert(`A supervisor with the call sign "${callSign}" already exists.`);
      return false;
    }

    // Build the single-line member string (name and certification may be empty)
    const memberString = supervisorMemberString(name || 'Supervisor', cert);

    const now = new Date();
    const hhmm = hhmmOf(now);

    const newSupervisor: Supervisor = {
      id: newTeamId(),
      team: callSign,
      member: memberString,
      // Comes in unavailable (shown so), like a team made in event setup, until dispatch frees it.
      status: 'On Break',
      location: 'Roaming',
      log: [{ timestamp: now.getTime(), message: `${hhmm} - Supervisor created` }],
      originalPost: 'Roaming',
    };

    try {
      await updateEvent({
        supervisor: [...(event.supervisor || []), newSupervisor],
      });

      // The dialog closes itself, or stays open for the next supervisor.
      setTeamName('');
      setMemberName('');
      setMemberCert('');
      return true;
    } catch (error) {
      console.error('Error saving supervisor:', error);
      alert('Error saving supervisor. Please try again.');
      return false;
    }
  }, [event, teamName, memberName, memberCert, updateEvent]);

  const handleEditSupervisor = useCallback((supervisor: Supervisor) => {
    setTeamName(supervisor.team);

    // Parse "Name [CERT]" into fields
    const match = supervisor.member?.match(/^(.+?)\s\[(.+?)\]$/);
    const name = match ? match[1].trim() : (supervisor.member || '').trim();
    const cert = match ? match[2].trim() : '';

    setMemberName(name);     // optional
    setMemberCert(cert);     // optional

    // keep team fields for teams untouched
    setEditSupervisorOriginalName(supervisor.team);
    setShowEditSupervisorModal(true);
  }, []);

  const handleSaveEditedSupervisor = useCallback(async () => {
    if (!event || !editSupervisorOriginalName) return;

    const newCallSign = teamName.trim();
    const cert = memberCert.trim();
    const name = memberName.trim(); // optional

    if (!newCallSign) {
      alert('Supervisor Call Sign is required.');
      return;
    }

    // if call sign changed, prevent duplicates
    if (
      editSupervisorOriginalName !== newCallSign &&
      event.supervisor?.some(s => s.team.toLowerCase().trim() === newCallSign.toLowerCase())
    ) {
      alert(`A supervisor with the call sign "${newCallSign}" already exists.`);
      return;
    }

    const memberString = supervisorMemberString(name || 'Supervisor', cert);

    const now = new Date();
    const hhmm = hhmmOf(now);

    const updatedSupervisor = (event.supervisor || []).map(s => {
      if (s.team !== editSupervisorOriginalName) return s;
      return {
        ...s,
        team: newCallSign,
        member: memberString,
        log: [
          ...(s.log || []),
          {
            timestamp: now.getTime(),
            message: `${hhmm} - supervisor edited${
              editSupervisorOriginalName !== newCallSign ? ` (renamed from ${editSupervisorOriginalName})` : ''
            }`,
          },
        ],
      };
    });

    try {
      await updateEvent({ supervisor: updatedSupervisor });

      setTeamName('');
      setMemberName('');
      setMemberCert('');
      setEditSupervisorOriginalName(null);
      setShowEditSupervisorModal(false);
    } catch (error) {
      console.error('Error saving supervisor changes:', error);
      alert('Error saving supervisor changes. Please try again.');
    }
  }, [event, teamName, memberName, memberCert, editSupervisorOriginalName, updateEvent]);


  const handleDeleteSupervisor = useCallback(async (supervisorNameToDelete: string) => {
    if (!event) return;

    const remainingSupervisor = (event.supervisor || []).filter(s => s.team !== supervisorNameToDelete);

    await updateEvent({
      supervisor: remainingSupervisor
    });
  }, [event, updateEvent]);

  const handleSaveNewTeam = useCallback(async (team: TeamDraft) => {
    const trimmedName = team.name;

    // Pass a function to updateEvent to get the LATEST 'event' from server
    await updateEvent((currentEvent) => {
      // Check for duplicates using the FRESH currentEvent
      if (isDuplicateTeamName(trimmedName, currentEvent.staff || [])) {
        throw new Error(`A team with the name "${trimmedName}" already exists.`);
        // Note: Throwing here cancels the transaction
      }

      const membersStrings = team.members.map(m => `${m.name} [${m.cert}]${m.lead ? ' (Lead)' : ''}`);

      const staffEntry: Staff = {
        id: newTeamId(),
        team: trimmedName,
        members: membersStrings,
        // Comes in unavailable (shown so), like a team made in event setup, until dispatch frees it.
        status: 'On Break',
        location: '',
        // Made during the event: when, as every other log line says.
        log: [{ timestamp: Date.now(), message: `${hhmmOf(new Date())} - Team created` }]
      };

      return { staff: [...(currentEvent.staff || []), staffEntry] };
    });
  }, [updateEvent]);

  const handleEditTeam = useCallback((staff: Staff) => {
    setEditTeamOriginalName(staff.team);
    setShowEditTeamModal(true);
  }, []);

  const editingTeam = useMemo<TeamDraft | undefined>(() => {
    if (!editTeamOriginalName || !event) return undefined;
    const staff = (event.staff || []).find(s => s.team === editTeamOriginalName);
    if (!staff) return undefined;
    const members = (staff.members || []).map((m) => {
      const lead = m.includes('(Lead)');
      const nameCertMatch = m.match(/^(.+?)\s\[(.+?)\]/);
      const name = nameCertMatch ? nameCertMatch[1].trim() : m.trim();
      const cert = nameCertMatch ? nameCertMatch[2].trim() : '';
      return { name, cert, lead };
    });
    return { name: staff.team, members };
  }, [editTeamOriginalName, event]);

  const allTeamNames = useMemo(
    () => (event?.staff || []).map(s => s.team),
    [event]
  );
  const teamNamesExcludingEdited = useMemo(
    () => (event?.staff || []).filter(s => s.team !== editTeamOriginalName).map(s => s.team),
    [event, editTeamOriginalName]
  );

  const handleSaveEditedTeam = useCallback(async (team: TeamDraft) => {
    if (!event || !editTeamOriginalName) return;

    const newName = team.name;
    const oldName = editTeamOriginalName;

    if (oldName !== newName && isDuplicateTeamName(newName, event.staff || [])) {
      alert(`A team with the name "${newName}" already exists. Please choose a different name.`);
      throw new Error(`A team with the name "${newName}" already exists.`);
    }

    const membersStrings = team.members.map(m => `${m.name} [${m.cert}]${m.lead ? ' (Lead)' : ''}`);

    const now = new Date();
    const hhmm = hhmmOf(now);

    const updatedStaff = (event.staff || []).map(s => {
      if (s.team !== oldName) return s;
      return {
        ...s,
        team: newName,
        members: membersStrings,
        log: [
          ...(s.log || []),
          { timestamp: now.getTime(), message: `${hhmm} - team edited${oldName !== newName ? ` (renamed from ${oldName})` : ''}` }
        ]
      };
    });

    const updatedCalls = oldName !== newName ? (event.calls || []).map(c => {
      let assignedTeam = c.assignedTeam || [];
      let detachedTeams = c.detachedTeams || [];

      if (assignedTeam.includes(oldName)) {
        assignedTeam = assignedTeam.map(t => (t === oldName ? newName : t));
      }
      if (detachedTeams.length) {
        detachedTeams = detachedTeams.map(dt => dt.team === oldName ? { ...dt, team: newName } : dt);
      }

      return (assignedTeam !== c.assignedTeam || detachedTeams !== c.detachedTeams)
        ? { ...c, assignedTeam, detachedTeams }
        : c;
    }) : event.calls;

    try {
      await updateEvent({ staff: updatedStaff, calls: updatedCalls });
      setEditTeamOriginalName(null);
    } catch (error) {
      console.error('Error saving team changes:', error);
      alert('Error saving team changes. Please try again.');
      throw error;
    }
  }, [event, editTeamOriginalName, updateEvent]);

  const handleDeleteTeam = useCallback(async (teamNameToDelete: string) => {
    if (!event) return;

    const now = new Date();
    const hhmm = hhmmOf(now);

    const remainingStaff = (event.staff || []).filter(s => s.team !== teamNameToDelete);

    const updatedCalls = (event.calls || []).map(c => {
      if (!c.assignedTeam?.includes(teamNameToDelete)) return c;

      const newAssigned = (c.assignedTeam || []).filter(t => t !== teamNameToDelete);
      const newStatus =
        newAssigned.length === 0
          ? 'Pending'
          : c.status;

      const log: CallLogEntry = {
        timestamp: now.getTime(),
        message: `${hhmm} - ${teamNameToDelete} removed (team deleted).`
      };

      return {
        ...c,
        assignedTeam: newAssigned,
        status: newStatus,
        log: [...(c.log || []), log]
      };
    });

    await updateEvent({
      staff: remainingStaff,
      calls: updatedCalls
    });
  }, [event, updateEvent]);

  const [teamStatusMap, setTeamStatusMap] = useState<{ [callId: string]: { [team: string]: string } }>({});


  const getCallRowClass = (call: Call) => {
    if (!Array.isArray(call.assignedTeam)) return '';

    if (!event) return '';

    const statuses = call.assignedTeam
      .map(t => findUnit(event, t)?.status)
      .filter((status): status is string => status !== undefined);

    return getRowStatusClass(statuses);
  };

  async function handleAgeSexBlur(callId: string) {
    const call = event?.calls.find(c => c.id === callId);
    if (!call) return;

    const { age, gender } = parseAgeSex(editValue);
    const newAge = age || '';
    const newGender = gender || '';

    const hasChange = (call.age || '') !== newAge || (call.gender || '') !== newGender;
    if (hasChange) {
      const now = new Date();
      const hhmm = hhmmOf(now);
      const updatedCall = {
        ...call,
        age: newAge,
        gender: newGender,
        log: [...(call.log || []), { timestamp: now.getTime(), message: `${hhmm} - Age/Sex set to ${formatAgeSex(newAge, newGender) || 'N/A'}.` }]
      };
      const updated = event!.calls.map(c => c.id === callId ? updatedCall : c);
      await updateEvent({ calls: updated });
    }
    setEditingCell(null);
  }


  const handleSupervisorStatusChange = useCallback(async (supervisor: Staff, newStatus: string, detail?: string) => {
    // Same as handleStatusChange: equipment-run statuses go through the call flow.
    const equipmentCall = EQUIPMENT_RUN_STATUSES.includes(newStatus)
      ? event?.calls.find(c => c.equipmentTeams?.includes(supervisor.team) && !RESOLVED_CALL_STATUSES.includes(c.status))
      : undefined;
    if (equipmentCall) {
      handleTeamStatusChangeRef.current(equipmentCall.id, supervisor.team, newStatus);
      return;
    }
    // Read the event as it is now (not this render's copy), so a status change and a location
    // change made together (e.g. Available, which moves the unit back to its post) both land.
    await updateEvent((currentEvent) => {
      const now = Date.now();
      const { supervisor: updatedSupervisors = currentEvent.supervisor || [], calls } = teamStatusChange(currentEvent, supervisor.team, newStatus, {
        now,
        detail,
        extra: (unit) => extrasRef.current.statusPatch(currentEvent, unit as Staff, newStatus, newStatus === 'Transporting' ? undefined : detail),
      });
      // Available after 'Returning Eq': what it was bringing back is at its staging location.
      const current = (currentEvent.supervisor || []).find(s => s.team === supervisor.team);
      const returned = current?.status === RETURNING_EQ && newStatus === 'Available'
        ? returnAllFromUnit({ ...fleetOf(currentEvent), supervisor: updatedSupervisors }, currentEvent, supervisor.team, now)
        : null;
      return {
        supervisor: returned ? returned.supervisor : updatedSupervisors,
        ...(calls && { calls }),
        ...(returned && { eventEquipment: returned.eventEquipment }),
      };
    });
  }, [event?.calls, updateEvent]);

  const handleSupervisorLocationChange = useCallback(async (supervisor: Staff, newLocation: string) => {
    // A tracked unit's Location is where it is, never its post (D66). Location never sets a status:
    // a supervisor can be Available in the clinic.
    const tracked = trackedUnitsRef.current.has(supervisor.team);
    await updateEvent((currentEvent) => ({
      supervisor: (currentEvent.supervisor || []).map(s => {
        if (s.team !== supervisor.team) return s;
        const now = Date.now();
        // Extension packs' fields for this change (e.g. a pack's own place picked as Location).
        const extra = extrasRef.current.locationPatch(currentEvent, s as unknown as Staff, newLocation);
        return {
          ...s,
          ...extra.patch,
          location: newLocation,
          log: [
            ...(s.log || []),
            { timestamp: now, message: `${hhmmOf(now)} - ${tracked ? 'Location' : 'Post'} changed to ${newLocation}` },
            ...extra.logMessages.map((m) => ({ timestamp: now, message: `${hhmmOf(now)} - ${m}` })),
          ],
        };
      }),
    }), { locationEdits: [supervisor.team] });
  }, [updateEvent]);

  // Helper to convert equipment data to EquipmentItem format
  const getEquipmentItems = (): EquipmentItem[] => {
    if (!event) return [];
    const items: EquipmentItem[] = [];
    
    // If eventEquipment exists and has items, use ONLY that (deleted items won't be in the array)
    // Otherwise fall back to venue equipment
    const equipmentSource = (event.eventEquipment && event.eventEquipment.length > 0) 
      ? event.eventEquipment 
      : (event?.venue?.equipment || []);
    
    equipmentSource.forEach(eq => {
      const eqName = typeof eq === 'string' ? eq : eq.name;
      const eventEq = event.eventEquipment?.find(e => e.name === eqName);
      
      // Get staging location - prefer eventEquipment's defaultLocation, fallback to equipment location from venue
      // (an event item's own location is where it is now, not where it lives)
      const stagingLocation = eventEq
        ? stagingLocationOf(eventEq, event)
        : (typeof eq !== 'string' && eq.location) || 'Staging';
      
      // Check if equipment is on any active call
      const activeCall = event.calls?.find(c => 
        c.equipment?.includes(eqName) && 
        !['Resolved', 'Delivered', 'Refusal', 'NMM', 'Treat and Release'].includes(c.status)
      );
      
      // Determine delivery team
      const deliveryTeam = activeCall?.equipmentTeams?.[0];
      
      // Where it is: its holder (a post, a unit or a clinic), see equipmentCustody.ts
      const custody = eventEq ? custodyOf(eventEq, event) : undefined;
      const currentLocation = custody?.holder.name ?? eventEq?.location;
      
      // Check if equipment is in clinic
      const inClinic = currentLocation === 'In Clinic' || eventEq?.status === 'In Clinic';
      
      // Determine status
      let status: string;
      if (activeCall) {
        // Get the call display number for this call
        const callNum = callDisplayNumberMap.get(activeCall.id) || activeCall.order;
        status = `Call ${callNum}`;
      } else if (inClinic) {
        status = 'In Clinic';
      } else {
        status = eventEq?.status || 'Available';
      }
      
      items.push({
        name: eqName,
        stagingLocation: stagingLocation,
        currentLocation: currentLocation || stagingLocation,
        status: status,
        callId: activeCall?.id,
        deliveryTeam: deliveryTeam,
        needsRefresh: inClinic && !activeCall, // Only needs refresh if in clinic but not on active call
        notes: eventEq?.notes,
        phase: custody?.phase,
        holder: custody?.holder,
        assignedTeam: eventEq?.assignedTeam ?? null,
      });
    });
    
    return items;
  };

  // Manual equipment edits on its card (the dispatcher's override): each one
  // goes through equipmentCustody.ts, so the holder, the custody log and a
  // unit left in 'Returning Eq' with nothing to return all stay consistent.
  const saveEquipmentChange = useCallback(async (change: (fleet: Fleet, current: Event, t: number) => Fleet) => {
    await updateEvent((current) => {
      const before: Fleet = { ...fleetOf(current), eventEquipment: materializeEquipment(current) };
      return changedFleet(fleetOf(current), change(before, current, Date.now()));
    });
  }, [updateEvent]);

  const handleEquipmentStatusChange = useCallback(async (equipmentName: string, newStatus: string) => {
    try {
      await saveEquipmentChange((fleet, current, t) => {
        const eq = fleet.eventEquipment.find(e => e.name === equipmentName);
        if (!eq) return fleet;
        const custody = custodyOf(eq, current);
        if (newStatus === 'Available') {
          // Back where it is waiting, or to its staging location when a unit or clinic had it.
          return returnEquipment(fleet, current, equipmentName, t, 'dispatcher', custody.holder.kind === 'post' ? custody.holder.name : undefined);
        }
        if (newStatus === 'In Clinic') return moveEquipment(fleet, current, equipmentName, 'Clinic', t);
        return { ...fleet, eventEquipment: fleet.eventEquipment.map(e => e.name === equipmentName ? { ...e, status: newStatus as EquipmentStatus } : e) };
      });
    } catch (error) {
      console.error('Error updating equipment status:', error);
      toast.error('Failed to update equipment status');
    }
  }, [saveEquipmentChange]);

  // A post, a unit (it has it now) or a clinic.
  const handleEquipmentLocationChange = (equipmentName: string, newLocation: string) => {
    void saveEquipmentChange((fleet, current, t) => moveEquipment(fleet, current, equipmentName, newLocation, t));
  };

  // Back at its staging location (after the clinic, or a return by hand).
  const handleEquipmentMarkReady = (equipmentName: string) => {
    void saveEquipmentChange((fleet, current, t) => returnEquipment(fleet, current, equipmentName, t));
  };

  const handleEquipmentDelete = useCallback(async (equipmentName: string) => {
    if (!event) return;
    
    const confirmDelete = window.confirm(`Delete equipment "${equipmentName}" from this event?`);
    if (!confirmDelete) return;

    try {
      // Remove from eventEquipment array (event-specific equipment)
      const updatedEventEquipment = (event.eventEquipment || []).filter(
        eq => eq.name !== equipmentName
      );

      await updateEvent({
        eventEquipment: updatedEventEquipment
      });

      toast.success(`Deleted equipment: ${equipmentName}`);
    } catch (error) {
      console.error('Error deleting equipment:', error);
      toast.error('Failed to delete equipment');
    }
  }, [event, updateEvent]);

  // Vehicles (#176): added, moved, loaded and removed from the Vehicles tab.
  const handleAddVehicle = useCallback(async (name: string, location: string) => {
    if (!event) return;
    if (eventVehicles(event).some((v) => v.name.toLowerCase() === name.toLowerCase())) {
      toast.error(`A vehicle named "${name}" already exists.`);
      return;
    }
    await updateEvent((current) => ({
      eventVehicles: [...(current.eventVehicles ?? []), { id: `veh_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, name, ...(location ? { location } : {}) }],
    }));
    toast.success(`Added vehicle: ${name}`);
  }, [event, updateEvent]);

  const handleVehicleLocationChange = useCallback((vehicleId: string, location: string) => {
    void updateEvent((current) => ({
      eventVehicles: (current.eventVehicles ?? []).map((v) => (v.id === vehicleId ? { ...v, location: location || undefined } : v)),
    }));
  }, [updateEvent]);

  const handleVehicleEquipmentChange = useCallback((vehicleId: string, equipmentNames: string[]) => {
    void saveEquipmentChange((fleet, current, t) => {
      const vehicle = eventVehicles(current).find((v) => v.id === vehicleId);
      if (!vehicle) return fleet;
      let next = fleet;
      for (const eq of fleet.eventEquipment) {
        const on = eq.defaultLocation === vehicle.name || eq.location === vehicle.name;
        const wanted = equipmentNames.includes(eq.name);
        if (wanted && !on) next = setEquipmentVehicle(next, current, eq.name, vehicle, t);
        else if (!wanted && on) next = setEquipmentVehicle(next, current, eq.name, null, t);
      }
      return next;
    });
  }, [saveEquipmentChange]);

  const handleVehicleDelete = useCallback(async (vehicleId: string) => {
    if (!event) return;
    const vehicle = eventVehicles(event).find((v) => v.id === vehicleId);
    if (!vehicle || !window.confirm(`Delete vehicle "${vehicle.name}" from this event?`)) return;
    // Its equipment stays where the vehicle was.
    await saveEquipmentChange((fleet, current, t) =>
      fleet.eventEquipment
        .filter((eq) => eq.defaultLocation === vehicle.name || eq.location === vehicle.name)
        .reduce((acc, eq) => setEquipmentVehicle(acc, current, eq.name, null, t), fleet)
    );
    await updateEvent((current) => ({ eventVehicles: (current.eventVehicles ?? []).filter((v) => v.id !== vehicleId) }));
    toast.success(`Deleted vehicle: ${vehicle.name}`);
  }, [event, saveEquipmentChange, updateEvent]);

  // getEquipmentItems() (above) only renders event.eventEquipment once it has
  // any items at all — otherwise it falls back to showing the venue's raw
  // catalog. Appending straight onto an empty eventEquipment array would flip
  // that fallback off and make every other venue equipment card vanish, so
  // any add-equipment path materializes the venue catalog into eventEquipment
  // first (a no-op once it's already populated).
  const materializeEventEquipment = useCallback((currentEvent: Event): EventEquipment[] => materializeEquipment(currentEvent), []);

  // Adds a one-off item that exists only for this event (not part of the
  // venue's equipment catalog) — e.g. a piece of gear borrowed just for
  // today. Opened via the "+" dropdown's "Add Equipment" option.
  const handleAddTemporaryEquipment = useCallback(async (name: string, location?: string) => {
    if (!event) return;
    const trimmedName = name.trim();
    if (!trimmedName) return;

    const startLocation = location?.trim() || 'Staging';

    const newEquipment: EventEquipment = {
      id: `eq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      name: trimmedName,
      status: 'Available' as EquipmentStatus,
      location: startLocation,
      defaultLocation: startLocation,
      assignedTeam: null,
      notes: 'Temporary — added for this event only',
    };

    await updateEvent({
      eventEquipment: [...materializeEventEquipment(event), newEquipment]
    });

    toast.success(`Added equipment: ${trimmedName}`);
  }, [event, updateEvent, materializeEventEquipment]);


  const handleTeamStatusChange = (callId: string, team: string, newStatus: string, clinicId?: string, transportUnitValue?: string, custodyBy: CustodyActor = 'status') => {
    setTeamStatusMap(prev => {
      const updatedStatusMap = { ...prev };
      if ([...RESOLVING_STATUSES, 'Detached', 'Delivering', 'Delivered Eq'].includes(newStatus)) {
        // Remove team's status from this call in teamStatusMap when detaching
        if (updatedStatusMap[callId]) {
          delete updatedStatusMap[callId][team];
        }
      } else {
        // Normal update for non-detaching statuses
        updatedStatusMap[callId] = {
          ...(updatedStatusMap[callId] || {}),
          [team]: newStatus
        };
      }
      return updatedStatusMap;
    });

    if (!event) return;
    const patch = callStatusChange(event, {
      callId,
      team,
      status: newStatus,
      now: Date.now(),
      clinicId,
      transportUnit: transportUnitValue,
      custodyBy,
      // Before the change above: what each unit was doing on this call, for the combined status and a later revert.
      teamStatuses: teamStatusMap[callId] ?? {},
    });
    if (!patch) return;
    updateEvent({ ...patch, postAssignments });
  };

  // The unit sent to fetch it has it: on a call that is its 'En Route Eq', otherwise just the equipment changes hands.
  const handleEquipmentPickedUp = (equipmentName: string, by: CustodyActor = 'dispatcher') => {
    const eq = event?.eventEquipment?.find(e => e.name === equipmentName);
    const unit = eq?.assignedTeam;
    if (!event || !eq || !unit) return;
    const unitStatus = [...(event.staff || []), ...(event.supervisor || [])].find(u => u.team === unit)?.status;
    const call = event.calls.find(c => c.equipmentTeams?.includes(unit) && !RESOLVED_CALL_STATUSES.includes(c.status));
    if (call && unitStatus === RETRIEVING_EQ) {
      handleTeamStatusChange(call.id, unit, 'En Route Eq', undefined, undefined, by);
      return;
    }
    void saveEquipmentChange((fleet, current, t) => pickUpEquipment(fleet, current, unit, t, by, equipmentName));
  };

  // Pickup and return suggestions from live tracking (equipmentArrivals.ts):
  // offered on the equipment card and announced once; nothing changes until confirmed.
  const [dismissedArrivals, setDismissedArrivals] = useState<Set<string>>(() => new Set());
  const unitsAtPost = unitTracking?.atPost;
  const arrivals = useMemo(
    () => (event?.mapMode === 'tak' ? equipmentArrivals(event, unitsAtPost).filter(a => !dismissedArrivals.has(arrivalKey(a))) : []),
    [event, unitsAtPost, dismissedArrivals]
  );
  const announcedArrivals = useRef(new Set<string>());
  useEffect(() => {
    for (const a of arrivals) {
      const key = arrivalKey(a);
      if (announcedArrivals.current.has(key)) continue;
      announcedArrivals.current.add(key);
      toast.info(arrivalQuestion(a));
    }
  }, [arrivals]);
  const confirmArrival = (a: EquipmentArrival) => {
    if (a.kind === 'picked_up') handleEquipmentPickedUp(a.equipmentName, 'tracking');
    else void saveEquipmentChange((fleet, current, t) => returnEquipment(fleet, current, a.equipmentName, t, 'tracking', a.post));
  };
  const dismissArrival = (a: EquipmentArrival) => setDismissedArrivals(prev => new Set(prev).add(arrivalKey(a)));

  // Lets the team card's status handler (a stable useCallback) hand equipment-run statuses to the call flow above.
  const handleTeamStatusChangeRef = useRef(handleTeamStatusChange);
  handleTeamStatusChangeRef.current = handleTeamStatusChange;

  // Reverses a single detached-team entry (regular team, equipment run, or auto-detached
  // supervisor): restores its prior status/location, re-attaches it to the call, and — for a
  // regular team — recomputes the call's composite status and clears clinic membership if
  // nothing else on the call is still Delivered.
  const handleRevertDetachment = (callId: string, team: string) => {
    const call = event?.calls.find(c => c.id === callId);
    if (!call) return;
    const detachedEntry = call.detachedTeams?.find(d => d.team === team);
    if (!detachedEntry) return;

    const kind = detachedEntry.kind || 'team';
    const confirmMessage =
      kind === 'equipment' ? t('Revert this equipment status and reattach it to the team?')
      : kind === 'supervisor' ? t('Revert this supervisor detachment and reattach them to the call?')
      : t('Revert this status and reopen the call?');

    if (!confirm(confirmMessage)) return;

    const restoredStatus = detachedEntry.previousStatus || (kind === 'equipment' ? 'En Route Eq' : 'En Route');
    const now = new Date();
    const hhmm = hhmmOf(now);
    const logMessage = `${hhmm} - ${team} status reverted, ${kind === 'supervisor' ? 'supervisor reattached' : kind === 'equipment' ? 'equipment run reattached' : 'call reopened'}`;

    setTeamStatusMap(prev => ({
      ...prev,
      [callId]: {
        ...(prev[callId] || {}),
        [team]: restoredStatus
      }
    }));

    const updatedCalls = (event?.calls || []).map(c => {
      if (c.id !== callId) return c;

      const remainingDetached = (c.detachedTeams || []).filter(d => d.team !== team);
      const updatedLog = [...(c.log || []), { timestamp: now.getTime(), message: logMessage }];

      let updatedAssignedTeam = c.assignedTeam || [];
      let updatedEquipmentTeams = c.equipmentTeams || [];

      if (!updatedAssignedTeam.includes(team)) {
        updatedAssignedTeam = [...updatedAssignedTeam, team];
      }
      if (kind === 'equipment' && !updatedEquipmentTeams.includes(team)) {
        updatedEquipmentTeams = [...updatedEquipmentTeams, team];
      }

      let newCallStatus = c.status;
      let clinicFlag = c.clinic;
      let clinicId = c.clinicId;
      let outcome = c.outcome;

      // Only the team whose OWN status change actually resolved the call
      // (reason is the resolving status itself, not 'Auto-detached') reopens
      // it on revert — reverting one of the other teams/equipment the
      // resolving cascade auto-released just restores that one team; the
      // call stays resolved via whichever distinction is still recorded.
      if (kind === 'team' && detachedEntry.reason !== 'Auto-detached') {
        if (restoredStatus === 'Transporting') newCallStatus = 'Transporting';
        else if (restoredStatus === 'On Scene') newCallStatus = 'On Scene';
        else newCallStatus = 'En Route';

        // If no other detached team on this call is still Delivered, the call is no longer
        // clinic-bound.
        const stillDelivered = remainingDetached.some(d => d.reason === 'Delivered');
        if (!stillDelivered) {
          clinicFlag = false;
          clinicId = undefined;
          outcome = undefined;
        }
      }

      return {
        ...c,
        status: newCallStatus,
        clinic: clinicFlag,
        clinicId,
        outcome,
        log: updatedLog,
        assignedTeam: updatedAssignedTeam,
        equipmentTeams: updatedEquipmentTeams,
        detachedTeams: remainingDetached,
      };
    });

    let updatedStaff = event?.staff;
    let updatedSupervisor = event?.supervisor;

    if (kind === 'supervisor') {
      updatedSupervisor = event?.supervisor?.map(s =>
        s.team === team
          ? {
              ...s,
              status: restoredStatus,
              location: detachedEntry.previousLocation || s.location,
              log: [...(s.log || []), { timestamp: now.getTime(), message: logMessage }],
            }
          : s
      );
    } else {
      updatedStaff = event?.staff.map(t =>
        t.team === team
          ? {
              ...t,
              status: restoredStatus,
              location: detachedEntry.previousLocation || call.location,
            }
          : t
      );
    }

    let updatedEquipment = event?.eventEquipment;
    if (kind === 'equipment' && detachedEntry.equipmentNames?.length) {
      // Back in the hands of the unit that delivered it.
      updatedEquipment = event?.eventEquipment?.map(eq =>
        detachedEntry.equipmentNames?.includes(eq.name)
          ? withCustody(eq, { phase: 'carried', holder: unitHolder(team) }, { t: now.getTime(), by: 'dispatcher' })
          : eq
      );
    }

    updateEvent({
      calls: updatedCalls,
      ...(updatedStaff && { staff: updatedStaff }),
      ...(updatedSupervisor && { supervisor: updatedSupervisor }),
      ...(updatedEquipment && { eventEquipment: updatedEquipment }),
    });
  };

  // Shared clinic-outcome change handler used by both ClinicTrackingTable and
  // ClinicTrackingCard. Selecting 'Transported' doesn't commit immediately — it opens
  // TransportUnitModal to capture the ambulance/transport unit number first.
  const handleClinicOutcomeChange = useCallback((callId: string, outcome: string) => {
    if (outcome === 'Transported') {
      setTransportUnitCallId(callId);
      setTransportUnitValue('');
      setShowTransportUnitModal(true);
      return;
    }

    updateEvent((current) => {
      return { calls: current.calls.map(c => c.id === callId ? clinicOutcomeChange(c, outcome, Date.now()) : c) };
    });
  }, [updateEvent]);

  const handleSubmitTransportUnit = useCallback(async () => {
    if (!transportUnitCallId) return;
    const callId = transportUnitCallId;
    const unit = transportUnitValue.trim();

    await updateEvent((current) => {
      return { calls: current.calls.map(c => c.id === callId ? clinicTransport(c, unit, Date.now()) : c) };
    });

    setShowTransportUnitModal(false);
    setTransportUnitCallId(null);
    setTransportUnitValue('');
  }, [transportUnitCallId, transportUnitValue, updateEvent]);

  // Calls-side "Transferred to ambulance" (Rolled from Scene) — same unit-number
  // prompt pattern as the clinic modal above, then routes through the normal
  // handleTeamStatusChange resolving cascade with the entered unit attached.
  const handleSubmitCallTransportUnit = useCallback(async () => {
    if (!callTransportUnitCallId || !callTransportUnitTeam) return;
    const unit = callTransportUnitValue.trim();
    handleTeamStatusChangeRef.current(callTransportUnitCallId, callTransportUnitTeam, 'Rolled from Scene', undefined, unit || undefined);

    setShowCallTransportUnitModal(false);
    setCallTransportUnitCallId(null);
    setCallTransportUnitTeam(null);
    setCallTransportUnitValue('');
  }, [callTransportUnitCallId, callTransportUnitTeam, callTransportUnitValue]);

  const handleRevertClinicOutcome = useCallback(async (callId: string) => {
    if (!confirm(t('Revert this clinic outcome?'))) return;

    await updateEvent((current) => {
      const callToUpdate = current.calls.find(c => c.id === callId);
      if (!callToUpdate) return {};

      const now = new Date();
      const hhmm = hhmmOf(now);
      const updatedCall = {
        ...callToUpdate,
        outcome: undefined,
        transportUnit: undefined,
        log: [...(callToUpdate.log || []), { timestamp: now.getTime(), message: `${hhmm} - Clinic outcome reverted to In Clinic` }]
      };
      return { calls: current.calls.map(c => c.id === callId ? updatedCall : c) };
    });
  }, [updateEvent, t]);

  const [showResolvedCalls, setShowResolvedCalls] = useState(false);

  const [teamSortMode, setTeamSortMode] = useState<'availability' | 'asc' | 'desc'>('asc');
  const [cardViewMode, setCardViewMode] = useState<'normal' | 'condensed'>('normal');
  const [callSortMode, setCallSortMode] = useState<CallSortMode>('newest');

  const [selectedLeftTab, setSelectedLeftTab] = useState<string>('teams');
  const [selectedRightTab, setSelectedRightTab] = useState<string>('calls');
  // Extension tabs that open themselves (`autoOpen`) do so once, including for a dispatcher who loads the page mid-way.
  const autoOpenedTabs = useRef(new Set<string>());
  const autoOpenSuppressed = useRef(false);
  // Full-screen (focus) view of one side of the board (#138), kept in the URL as ?focus=<tab>.
  const [focusedPane, setFocusedPane] = useState<FocusPane | null>(null);
  const focusUrlReady = useRef(false);
  useEffect(() => {
    const focus = parseFocus(new URLSearchParams(window.location.search).get(FOCUS_PARAM));
    if (focus) {
      setFocusedPane(focus.pane);
      if (focus.pane === 'left') setSelectedLeftTab(focus.tab);
      else setSelectedRightTab(focus.tab);
      // A URL that opens a tab full screen wins over a tab opening itself.
      autoOpenSuppressed.current = true;
    }
    focusUrlReady.current = true;
  }, []);
  useEffect(() => {
    if (!focusUrlReady.current) return;
    const tab = focusedPane === 'left' ? selectedLeftTab : focusedPane === 'right' ? selectedRightTab : null;
    const search = focusSearch(window.location.search, tab);
    if (search !== window.location.search) window.history.replaceState(window.history.state, '', `${window.location.pathname}${search}${window.location.hash}`);
  }, [focusedPane, selectedLeftTab, selectedRightTab]);
  // Full screen hides the navbar (a rule in globals.css), so the tab fills the screen.
  useEffect(() => {
    const root = document.documentElement;
    if (focusedPane) root.setAttribute('data-dispatch-focus', '');
    else root.removeAttribute('data-dispatch-focus');
    return () => root.removeAttribute('data-dispatch-focus');
  }, [focusedPane]);
  const toggleFocus = (pane: FocusPane) => setFocusedPane((current) => (current === pane ? null : pane));
  const openFocusWindow = (tab: string) => {
    window.open(`${window.location.pathname}${focusSearch(window.location.search, tab)}`, '_blank', 'noopener');
  };
  // Shows a right-side tab; leaves full-screen Teams/Supervisors/Equipment so it is visible.
  const showRightTab = (tab: string) => {
    setSelectedRightTab(tab);
    setFocusedPane((current) => (current === 'left' ? null : current));
  };
  // Which dispatch zone(s) the Calls tab is scoped to — the 'all' sentinel
  // means unfiltered ("All Calls"); it's mutually exclusive with any zone
  // id, enforced in the dropdown's onSelectionChange below, never both at
  // once. Replaces one-tab-per-zone with a single Calls tab + dropdown.
  const [callZoneFilter, setCallZoneFilter] = useState<Set<string>>(new Set(['all']));
  // Controlled so picking "All Calls" can close the dropdown itself while
  // picking a zone leaves it open for further multi-select picks.
  const [mobileTeamsSubTab, setMobileTeamsSubTab] = useState<'teams' | 'supervisors' | 'log'>('teams');
  // The phone's Equipment tab also holds Vehicles, while vehicles are on.
  const [mobileEquipmentSubTab, setMobileEquipmentSubTab] = useState<'equipment' | 'vehicles'>('equipment');
  const [showAddVehicleModal, setShowAddVehicleModal] = useState(false);
  const vehiclesOn = !!event?.vehiclesEnabled;
  const leftPanelTabs = leftPanelTabsFor(event);
  const leftPanelTabsRef = useRef(leftPanelTabs);
  leftPanelTabsRef.current = leftPanelTabs;
  // Vehicles turned off while their tab was showing.
  useEffect(() => {
    if (vehiclesOn) return;
    setSelectedLeftTab((tab) => (tab === 'vehicles' ? 'teams' : tab));
    setMobileEquipmentSubTab('equipment');
  }, [vehiclesOn]);
  const [mobileActiveTab, setMobileActiveTab] = useState<string>('teams');
  const [mobileSelectedClinicId, setMobileSelectedClinicId] = useState<string>('');
  // Set alongside switching to the Map tab from a team card's "view on
  // map" button. requestId must change on every click (not just teamName)
  // since the Map tab may already be open and wouldn't otherwise notice a
  // repeat request for the same team.
  const [mapTeamFocusRequest, setMapTeamFocusRequest] = useState<TeamFocusRequest | null>(null);
  const viewTeamOnMap = (teamName: string) => {
    setMapTeamFocusRequest({ teamName, requestId: Date.now() });
    showRightTab('map');
  };
  // Same as mapTeamFocusRequest/viewTeamOnMap, for a supervisor card's "view on map" button.
  const [mapSupervisorFocusRequest, setMapSupervisorFocusRequest] = useState<SupervisorFocusRequest | null>(null);
  const viewSupervisorOnMap = (supervisorName: string) => {
    setMapSupervisorFocusRequest({ supervisorName, requestId: Date.now() });
    showRightTab('map');
  };
  // Same as mapTeamFocusRequest/viewTeamOnMap, for an equipment card's "view on map" button.
  const [mapEquipmentFocusRequest, setMapEquipmentFocusRequest] = useState<EquipmentFocusRequest | null>(null);
  const viewEquipmentOnMap = (equipmentName: string) => {
    setMapEquipmentFocusRequest({ equipmentName, requestId: Date.now() });
    showRightTab('map');
  };
  // A call marker on the map (#94): shows the call on the Calls tab (all zones), opened, and scrolls to it.
  const openCallFromMap = (callId: string) => {
    const n = callDisplayNumberMap.get(callId);
    setCallZoneFilter(new Set(['all']));
    if (isMobile) {
      setMobileActiveTab('calls');
    } else {
      setOpenCallId(callId);
      showRightTab('calls');
    }
    setTimeout(() => {
      document.querySelector(`[data-testid="call-row-${n}"], [data-testid="call-card-${n}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 50);
  };
  // A piece of equipment on the map: shows it in the Equipment list and scrolls to it.
  const openEquipmentFromMap = (equipmentName: string) => {
    if (isMobile) {
      setMobileActiveTab('equipment');
      setMobileEquipmentSubTab('equipment');
    } else {
      setSelectedLeftTab('equipment');
      setFocusedPane((pane) => (pane === 'right' ? null : pane));
    }
    setTimeout(() => {
      document.querySelector(`[data-testid="equipment-card-${CSS.escape(equipmentName)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 50);
  };

  // Matches the lg breakpoint used by the desktop/mobile CSS split below —
  // keeps CallTrackingTable/Card and ClinicTrackingTable/Card from both being
  // mounted at once (they'd otherwise share data-testids and thrash React
  // state on every call/team update while off-screen).
  const isMobile = useIsMobile(1024);


  
  const undoLastRef = useRef<() => void>(() => {});
  useEffect(() => {
    undoLastRef.current = () => {
      // A change still being saved is the last one: wait for it, or the one before it would be undone.
      void saveOrderRef.current.settled().then(() => {
        const undo = lastUndoRef.current;
        if (!undo) return;
        lastUndoRef.current = null;
        void updateEvent((current) => undoPatch(current, undo), { undoable: false });
      });
    };
  }, [updateEvent]);

  useEffect(() => {
    const handleHotkey = (e: KeyboardEvent) => {
      // Ctrl+Z undoes the last board change (one level), except while typing or in a dialog.
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
        const active = document.activeElement as HTMLElement | null;
        const typing = !!active && (['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName) || active.isContentEditable);
        if (typing || document.querySelector('[role="dialog"]')) return;
        e.preventDefault();
        undoLastRef.current();
        return;
      }
      if (e.ctrlKey && e.key === 'Enter') {
        e.preventDefault();
        setShowQuickCallForm(true);
        setTimeout(() => {
          (document.querySelector('input[name="callLocation"]') as HTMLInputElement | null)?.focus();
        }, 10);
      }
      if (e.altKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setSelectedRightTab('map');
        setFocusedPane((current) => (current === 'left' ? null : current));
      }
      if (e.key === 'Escape') {
        setShowQuickCallForm(false);
        // Leaves full screen, unless Escape is closing a dialog or leaving a field.
        const active = document.activeElement;
        const inField = !!active && ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName);
        if (!inField && !document.querySelector('[role="dialog"]')) setFocusedPane(null);
      }
      // Alt+L cycles the left panel's lists. Never plain Tab: that's how someone without a mouse gets into the
      // board at all (WCAG 2.1.1).
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        const tabs = leftPanelTabsRef.current;
        setSelectedLeftTab((current) => tabs[(tabs.indexOf(current as LeftPanelTab) + 1) % tabs.length]!);
        // The list that had focus is gone, so focus goes to the picker that names the new one.
        document.querySelector<HTMLElement>('[data-testid="left-panel-select"] button, button[data-testid="left-panel-select"]')?.focus();
      }
    };
    // Single keydown listener for all page-level hotkeys.
    window.addEventListener('keydown', handleHotkey);
    return () => window.removeEventListener('keydown', handleHotkey);
  }, []);

   useEffect(() => {
    if (!eventId) {
      console.error('eventId is undefined or null, skipping event subscription');
      return;
    }

    if (isLiteMode) {
      let cancelled = false;

      const loadLiteEvent = async () => {
        try {
          const draft = await liteStore.get(eventId);
          if (cancelled) return;

          if (!draft) {
            setEvent(undefined);
            router.push('/lite/create');
            return;
          }

          const activeDraft =
            draft.status === 'draft' ? { ...draft, status: 'active' as const } : draft;

          if (activeDraft !== draft) {
            await liteStore.save(activeDraft);
          }

          const normalizedEvent = normalizeLiteDraftToEvent(activeDraft);
          setEvent((prev) => {
            if (!isEqual(prev, normalizedEvent)) {
              return normalizedEvent;
            }
            return prev;
          });
          setPostAssignments(normalizedEvent.postAssignments || {});
        } catch (error) {
          console.error('Error loading local event:', error);
          setEvent(undefined);
          router.push('/lite/create');
        }
      };

      void loadLiteEvent();
      // Changes made outside this page (a training step filled in for the trainee) arrive here.
      const unsubscribe = liteStore.subscribe?.(eventId, (draft) => {
        if (cancelled || !draft) return;
        const next = normalizeLiteDraftToEvent(draft);
        setEvent((prev) => (isEqual(prev, next) ? prev : next));
        setPostAssignments(next.postAssignments || {});
      });
      return () => {
        cancelled = true;
        unsubscribe?.();
      };
    }

    if (!user) {
      return;
    }
    let answered = false;
    // No answer yet: the copy saved on this computer, with the waiting changes on top.
    const openCopy = async () => {
      const copy = await loadSavedEvent(eventId, user.uid).catch(() => null);
      if (answered) return;
      if (!copy) return setNoCopy(true);
      if (eventRef.current) return;
      openedCopy(copy.savedAt);
      setFromCopy(true);
      serverEventRef.current = copy.event;
      const shown = withPending(copy.event, outboxRef.current);
      eventRef.current = shown;
      setEvent(shown);
      setPostAssignments(shown.postAssignments || {});
    };
    const waiting = setTimeout(() => void openCopy(), answerWait());
    const unsubscribe = dbService.subscribeToDocument<Event>(
      'events',
      eventId,
      (snap) => {
        answered = true;
        clearTimeout(waiting);
        setFromCopy(false);
        setNoCopy(false);
        if (snap.exists && snap.data) {
          const eventData = snap.data;
          const userEmail = user.email?.toLowerCase();
          const isSharedUser = eventData.sharedWith?.some(email => email.toLowerCase() === userEmail);
          const isOrgShow = eventData.isOrgEvent === true;

          if (eventData.userId && eventData.userId !== user.uid && !isAdmin && !isSharedUser && !isOrgShow) {
            console.error('Unauthorized access to event');
            sessionStorage.setItem('redirectPath', `/events/${eventId}/dispatch`);
            router.push('/?login=true&error=unauthorized');
            return;
          }
          // A scheduled event isn't running yet: its own page launches it (src/lib/calendar.ts).
          if (eventData.status === 'scheduled') {
            router.replace(`/events/${eventId}/scheduled`);
            return;
          }
          if (packDocMode) for (const store of eventDataStores()) store.onServerEvent?.(eventId, eventData);
          serverEventRef.current = packDocMode ? withPackDocs(eventData) : eventData;
          measureEvent(eventData);
          keepCopy(() => serverEventRef.current && withPackDocs(serverEventRef.current));
          setEvent(prev => {
            const incoming = freshenSnapshot(prev, withPending(packDocMode ? withPackDocs(eventData) : eventData, outboxRef.current));
            if (!isEqual(prev, incoming)) {
              setPostAssignments(incoming.postAssignments || {});
              return incoming;
            }
            return prev;
          });
        } else {
          setEvent(undefined);
          router.push('/venues/selection');
        }
      },
      (error) => {
        console.error('Error fetching event:', error);
        // Handle permission errors
        if (error instanceof ServiceError && error.code === 'permission-denied') {
          sessionStorage.setItem('redirectPath', `/events/${eventId}/dispatch`);
          router.push('/?login=true&error=unauthorized');
        }
      },
    );
    return () => {
      answered = true;
      clearTimeout(waiting);
      unsubscribe();
    };
  }, [eventId, user, router, isAdmin, isLiteMode, packDocMode, liteStore, outboxRef, keepCopy, openedCopy, measureEvent]);

  // Extension packs' own documents, merged into the event as they change.
  useEffect(() => {
    if (!packDocMode || !eventId || !user) return;
    const stores = eventDataStores();
    packMergesRef.current = stores.map(() => undefined);
    const stops = stores.map((store, i) =>
      store.subscribe(eventId, (merge) => {
        packMergesRef.current[i] = merge;
        keepCopy(() => serverEventRef.current && withPackDocs(serverEventRef.current));
        setEvent((prev) => {
          if (!prev) return prev;
          const next = freshenSnapshot(prev, withPending(merge(prev), outboxRef.current));
          return isEqual(prev, next) ? prev : next;
        });
      })
    );
    return () => stops.forEach((stop) => stop());
  }, [packDocMode, eventId, user, outboxRef, keepCopy]);

  // Lazily backfill/refresh event.clinics from the venue's clinic-flagged posts
  // (additive — never removes an entry, so existing calls' clinicId never orphans).
  useEffect(() => {
    if (!event || isEventEnded(event)) return;
    const synced = syncClinicsFromVenue(event.venue, event.clinics);
    if (!isEqual(synced, event.clinics || [])) {
      void updateEvent({ clinics: synced });
    }
  }, [event, updateEvent]);

  // Same lazy backfill/refresh, for dispatch-zone-flagged venue zones.
  useEffect(() => {
    if (!event || isEventEnded(event)) return;
    const synced = syncDispatchZonesFromVenue(event.venue, event.dispatchZones);
    if (!isEqual(synced, event.dispatchZones || [])) {
      void updateEvent({ dispatchZones: synced });
    }
  }, [event, updateEvent]);

  const handleRemoveTeamFromCall = async (callId: string, teamToRemove: string) => {
    // A team or a supervisor (e.g. one sent to bring equipment), read from the event as it is now.
    await updateEvent((current) => {
      return removeTeamFromCall(current, { callId, team: teamToRemove, now: Date.now(), callNumber: callDisplayNumberMap.get(callId) }) ?? {};
    });
  };


  // Mark a call as duplicate
  const handleMarkDuplicate = async (callId: string) => {
    setSelectedDuplicateCallId(callId);
    setShowDuplicateModal(true);
    setContextMenu(null);
  };

  const handleResolveDuplicate = async (duplicateCallId: string, originalCallId: string) => {
    const duplicateCall = event?.calls.find(c => c.id === duplicateCallId);
    if (!duplicateCall) return;

    const now = new Date();
    const hhmm = hhmmOf(now);

    const originalCallNumber = callDisplayNumberMap.get(originalCallId);

    // Update call log with duplicate resolution
    const newLogEntry: CallLogEntry = {
      timestamp: now.getTime(),
      message: `${hhmm} - Resolved, duplicate to call #${originalCallNumber}`
    };

    // Update call: set duplicate & status
    const updatedCall: Call = {
      ...duplicateCall,
      duplicate: true,
      duplicateOf: originalCallId,
      status: 'Resolved',
      // Clear assigned teams when marking as duplicate
      assignedTeam: [],
      log: [...(duplicateCall.log || []), newLogEntry]
    };

    // If there were teams assigned to this duplicate call, we should free them up
    if (duplicateCall.assignedTeam && duplicateCall.assignedTeam.length > 0) {
      const updatedStaff = event?.staff.map(staff => {
        if (duplicateCall.assignedTeam?.includes(staff.team)) {
          // Free up the team - set them back to Available status at their original location
          const teamLogEntry: TeamLogEntry = {
            timestamp: now.getTime(),
            message: `${hhmm} - freed from duplicate call #${callDisplayNumberMap.get(duplicateCallId)}, back to post`
          };
          
          return {
            ...staff,
            status: 'Available',
            location: staff.originalPost || staff.location || 'Unknown',
            log: [...(staff.log || []), teamLogEntry]
          };
        }
        return staff;
      });

      // Update both calls and staff
      const updatedCalls = event?.calls.map(c => c.id === duplicateCallId ? updatedCall : c);
      
      await updateEvent({ 
        calls: updatedCalls,
        staff: updatedStaff,
        postAssignments
      });
    } else {
      // Just update the call
      const updatedCalls = event?.calls.map(c => c.id === duplicateCallId ? updatedCall : c);
      await updateEvent({ calls: updatedCalls });
    }

    setShowDuplicateModal(false);
    setSelectedDuplicateCallId(null);
  };

  const handleTogglePriority = async (callId: string, priority: boolean) => {
    const call = event?.calls.find(c => c.id === callId);
    if (!call) return;

    // Get the current time in HHMM format
    const now = new Date();
    const hhmm =
      hhmmOf(now);

    // Build log message based on checked status
    const logMessage = `${hhmm} - ${
      priority ? 'marked as Priority' : 'unmarked as Priority'
    }`;

    // Add the new log entry
    const updatedCall = {
      ...call,
      priority,
      log: [...(call.log || []), { timestamp: now.getTime(), message: logMessage }]
    };

    // Update the calls array
    const updatedCalls = event?.calls.map(c =>
      c.id === callId ? updatedCall : c
    );

    await updateEvent({ calls: updatedCalls });
  };

  // Toggle Priority (as before)
  const handleTogglePriorityFromMenu = async (callId: string) => {
    const call = event?.calls.find(c => c.id === callId);
    if (!call) return;

    await handleTogglePriority(callId, !call.priority);
    setContextMenu(null);
  };

  // Pins/unpins a call — unlike priority, this never adds a log entry, and
  // gets forced back off automatically once the call resolves (see the
  // resolve branches in handleTeamStatusChange and the clinic-outcome
  // handlers below).
  const handleTogglePin = async (callId: string) => {
    const call = event?.calls.find(c => c.id === callId);
    if (!call) return;

    const updatedCalls = event?.calls.map(c =>
      c.id === callId ? { ...c, pin: !c.pin } : c
    );

    await updateEvent({ calls: updatedCalls });
    setContextMenu(null);
  };

  // Close menu when clicking elsewhere
  useEffect(() => {
    const handleClickOutside = () => setContextMenu(null);
    const handleScroll = () => setContextMenu(null);

    if (contextMenu) {
      document.addEventListener('click', handleClickOutside);
      document.addEventListener('scroll', handleScroll, true);
      return () => {
        document.removeEventListener('click', handleClickOutside);
        document.removeEventListener('scroll', handleScroll, true);
      };
    }
  }, [contextMenu]);
  
  const addTeamLog = useCallback((staff: Staff, message: string): Staff => {
    const now = new Date();
    const hhmm =
      hhmmOf(now);
    const newEntry = { timestamp: now.getTime(), message: `${hhmm} - ${message}` };
    return {
      ...staff,
      log: [...(staff.log || []), newEntry],
    };
  }, []);

  const handleStatusChange = useCallback(async (staff: Staff, newStatus: string, detail?: string) => {
    const team = staff.team;

    // An equipment run's statuses fetch, carry and hand off equipment, which only the call flow does.
    const equipmentCall = EQUIPMENT_RUN_STATUSES.includes(newStatus)
      ? event?.calls.find(c => c.equipmentTeams?.includes(team) && !RESOLVED_CALL_STATUSES.includes(c.status))
      : undefined;
    if (equipmentCall) {
      handleTeamStatusChangeRef.current(equipmentCall.id, team, newStatus);
      return;
    }

    setTeamTimers(prev => ({ ...prev, [team]: Date.now() }));

    await updateEvent((currentEvent) => {
      const now = new Date();
      // Extension packs' fields and log lines for this change (e.g. an MCI zone set by Triage, cleared by Available).
      const { staff: updatedStaff = currentEvent.staff || [], calls: updatedCalls = currentEvent.calls || [] } = teamStatusChange(currentEvent, team, newStatus, {
        now: now.getTime(),
        detail,
        extra: (unit) => extrasRef.current.statusPatch(currentEvent, unit as Staff, newStatus, newStatus === 'Transporting' ? undefined : detail),
      });

      // Available after 'Returning Eq': what it was bringing back is at its staging location.
      if (staff.status === RETURNING_EQ && newStatus === 'Available') {
        const fleet = returnAllFromUnit({ ...fleetOf(currentEvent), staff: updatedStaff }, currentEvent, team, now.getTime());
        return { staff: fleet.staff, calls: updatedCalls, eventEquipment: fleet.eventEquipment };
      }

      return {
        staff: updatedStaff,
        calls: updatedCalls
      };
    });
  }, [updateEvent, event?.calls]);

  const handleLocationChange = useCallback(async (staff: Staff, newLocation: string) => {
    // A tracked team's Location is where it is, never its post, and never sets a status (D66).
    const tracked = trackedUnitsRef.current.has(staff.team);
    // Location never sets a status: a team can be Available in the clinic.
    await updateEvent((currentEvent) => ({
      staff: (currentEvent.staff || []).map(t => {
        if (t.team !== staff.team) return t;
        // Extension packs' fields for this change (e.g. a pack's own place picked as Location).
        const extra = extrasRef.current.locationPatch(currentEvent, t, newLocation);
        return extra.logMessages.reduce(
          (u, m) => addTeamLog(u, m),
          addTeamLog({ ...t, ...extra.patch, location: newLocation }, `${tracked ? 'Location' : 'Post'} changed to ${newLocation}`)
        );
      }),
    }), { locationEdits: [staff.team] });
  }, [updateEvent, addTeamLog]);

  const handleAddTeamToCall = async (callId: string, team: string) => {
    if (!team || !event) return;
    const patch = addTeamToCall(event, { callId, team, now: Date.now(), callNumber: callDisplayNumberMap.get(callId) });
    if (!patch) return;
    await updateEvent({ ...patch, postAssignments });

    setTeamToAdd(prev => ({ ...prev, [callId]: '' }));
  };    

  const handleCallUpdate = async (callId: string, updates: Partial<Call>) => {
    const updatedCalls = event?.calls?.map(call => 
      call.id === callId ? { ...call, ...updates } : call
    ) || [];
    await updateEvent({ calls: updatedCalls });
  };

 
  // Tracks when a team entered its current status, in ms since epoch
  const [teamTimers, setTeamTimers] = useState<{ [team: string]: number }>({});
  // Cache last known status per team so we only update on true status changes
  const lastTeamStatus = useRef<{ [team: string]: string }>({});
  // Cache last known "status since" per team derived from logs to avoid using Date.now() except on true status change
  const lastStatusSince = useRef<{ [team: string]: number }>({});

  const staffSignature = useMemo(() => {
    if (!event?.staff) return '';
    return event.staff
      .map(t => `${t.team}|${t.status}|${t.location}`)
      .join(',');
  }, [event?.staff]);

  useEffect(() => {
    if (!event?.staff && !event?.supervisor) return;
    
    setTeamTimers(prev => {
      const updated: { [team: string]: number } = { ...prev };
      const currentTeamNames = [
        ...(event.staff?.map(t => t.team) || []),
        ...(event.supervisor?.map(s => s.team) || [])
      ];
      
      // Handle regular teams
      event.staff?.forEach(team => {
        const key = team.team;
        const status = team.status;
        const location = team.location;
        const hadEntry = key in lastTeamStatus.current;
        const lastKey = lastTeamStatus.current[key];
        const combinedKey = `${status}|${location}`;
        
        if (!hadEntry) {
          lastTeamStatus.current[key] = combinedKey;
          const fromLog = team.statusSince ?? deriveStatusSinceFromLogs(team, event.calls);
          const seeded = typeof fromLog === 'number' ? fromLog : 
                      typeof updated[key] === 'number' ? updated[key] : Date.now();
          updated[key] = seeded;
          lastStatusSince.current[key] = seeded;
          return;
        }
        
        if (lastKey !== combinedKey) {
          lastTeamStatus.current[key] = combinedKey;
          const fromLog = team.statusSince ?? deriveStatusSinceFromLogs(team, event.calls);
          const newSince = typeof fromLog === 'number' ? fromLog : Date.now();
          updated[key] = newSince;
          lastStatusSince.current[key] = newSince;
        } else {
          // A stored statusSince (e.g. from another dispatcher's write) wins over the cache.
          const cached = team.statusSince ?? lastStatusSince.current[key];
          if (typeof cached === 'number') {
            updated[key] = cached;
            lastStatusSince.current[key] = cached;
          }
        }
      });
      
      // Handle supervisors
      event.supervisor?.forEach(supervisor => {
        const key = supervisor.team;
        const status = supervisor.status;
        const location = supervisor.location;
        const hadEntry = key in lastTeamStatus.current;
        const lastKey = lastTeamStatus.current[key];
        const combinedKey = `${status}|${location}`;
        
        if (!hadEntry) {
          lastTeamStatus.current[key] = combinedKey;
          const fromLog = supervisor.statusSince ?? deriveStatusSinceFromLogs(supervisor, event.calls);
          const seeded = typeof fromLog === 'number' ? fromLog : 
                      typeof updated[key] === 'number' ? updated[key] : Date.now();
          updated[key] = seeded;
          lastStatusSince.current[key] = seeded;
          return;
        }
        
        if (lastKey !== combinedKey) {
          lastTeamStatus.current[key] = combinedKey;
          const fromLog = supervisor.statusSince ?? deriveStatusSinceFromLogs(supervisor, event.calls);
          const newSince = typeof fromLog === 'number' ? fromLog : Date.now();
          updated[key] = newSince;
          lastStatusSince.current[key] = newSince;
        } else {
          const cached = supervisor.statusSince ?? lastStatusSince.current[key];
          if (typeof cached === 'number') {
            updated[key] = cached;
            lastStatusSince.current[key] = cached;
          }
        }
      });
      
      // Clean up removed teams/supervisors
      Object.keys(updated).forEach(teamKey => {
        if (!currentTeamNames.includes(teamKey)) {
          delete updated[teamKey];
          delete lastTeamStatus.current[teamKey];
          delete lastStatusSince.current[teamKey];
        }
      });
      
      return updated;
    });
  }, [event?.staff, event?.supervisor, event?.calls, staffSignature]);

  const getCurrentActiveTime = useCallback(() => getActivePostingTime(event?.postingTimes), [event?.postingTimes]);


  // Find the currently "active" posting time and then
  // set each team's location to the post they are assigned to for that time.
  const refreshAllPostsFromSchedule = useCallback(async () => {
    if (!event) return;

    const active = getCurrentActiveTime();
    if (!active) {
      toast.info('No active posting time to refresh.');
      return;
    }

    const assignments = postAssignments[active] || {};
    if (!Object.keys(assignments).length) {
      toast.info(`No assignments found for ${active}.`);
      return;
    }

    const busy = new Set(['En Route', 'On Scene', 'Transporting', 'In Clinic']);
    const now = new Date();
    const hhmm = hhmmOf(now);

    let changed = 0;
    const updatedStaff = (event.staff || []).map(t => {
      // find which post assigns this team
      const postForTeam = Object.entries(assignments).find(([, team]) => team === t.team)?.[0];
      if (!postForTeam) return t;

      // if you want to force even when busy, remove this busy check:
      if (busy.has(t.status)) {
        return t; // skip busy teams
      }

      if (t.location === postForTeam) return t;

      changed++;
      return {
        ...t,
        location: postForTeam,
        log: [
          ...(t.log || []),
          { timestamp: now.getTime(), message: `${hhmm} - Post changed to ${postForTeam} (manual refresh)` }
        ],
      };
    });

    if (changed > 0) {
      await updateEvent({ staff: updatedStaff });
      toast.success(`Refreshed ${changed} team${changed === 1 ? '' : 's'} to scheduled posts.`);
    } else {
      toast.info('No teams updated (either busy or already at scheduled posts).');
    }
  }, [event, postAssignments, getCurrentActiveTime, updateEvent]);

  // Update a single team (for the widget "Refresh Post" action)
  const refreshTeamFromSchedule = useCallback(async (teamName: string) => {
    if (!event) return;

    const active = getCurrentActiveTime();
    if (!active) {
      toast.info('No active posting time to refresh.');
      return;
    }
    const assignments = postAssignments[active] || {};
    const postForTeam = Object.entries(assignments).find(([, team]) => team === teamName)?.[0];

    if (!postForTeam) {
      toast.info(`No scheduled post for ${teamName} at ${active}.`);
      return;
    }

    const team = (event.staff || []).find(s => s.team === teamName);
    if (!team) return;

    // if you want to prevent moving busy teams, keep this:
    if (['En Route', 'On Scene', 'Transporting', 'In Clinic'].includes(team.status)) {
      toast.info(`${teamName} is busy; not moved.`);
      return;
    }

    if (team.location === postForTeam) {
      toast.info(`${teamName} is already at ${postForTeam}.`);
      return;
    }

    const now = new Date();
    const hhmm = hhmmOf(now);

    const updatedStaff = (event.staff || []).map(s =>
      s.team === teamName
        ? {
            ...s,
            location: postForTeam,
            log: [
              ...(s.log || []),
              { timestamp: now.getTime(), message: `${hhmm} - Post changed to ${postForTeam} (manual refresh)` }
            ],
          }
        : s
    );

    await updateEvent({ staff: updatedStaff });
    toast.success(`${teamName} › ${postForTeam}`);
  }, [event, postAssignments, getCurrentActiveTime, updateEvent]);

  const sortedAllCalls = useMemo(() => {
    if (!event?.calls) return [];
    return [...event.calls].sort((a, b) => parseInt(a.id) - parseInt(b.id)); // Oldest first
  }, [event?.calls]);
  
  const callDisplayNumberMap = useMemo(() => {
    const map = new Map();
    sortedAllCalls.forEach((call, index) => map.set(call.id, index + 1)); // 1 for first call
    return map;
  }, [sortedAllCalls]);

  // const activeCalls = useMemo(() => 
  //   sortedAllCalls.filter(call => call.status !== 'Resolved'), 
  //   [sortedAllCalls]
  // );

  function handleCellClick<K extends keyof Call>(callId: string, field: K, value?: Call[K]) {
    setEditingCell({ callId, field });
    setEditValue(typeof value === "string" ? value : value !== undefined && value !== null ? String(value) : "");
  }

  // function capitalize(str) {
  //   return str.charAt(0).toUpperCase() + str.slice(1);
  // }

  function camelCaseToTitle(str: string) {
    // Insert a space before all caps and capitalize the first letter
    return str
      .replace(/([A-Z])/g, ' $1') // chiefComplaint -> chief Complaint
      .replace(/^./, s => s.toUpperCase()); // chief Complaint -> Chief Complaint
  }

  async function handleCellBlur<K extends keyof Call>(callId: string, field: K) {
    const call = event?.calls.find(c => c.id === callId);
    if (!call) return;

    const prevValue = call[field];
    const newValue = editValue;

    if (prevValue !== newValue) {
      const now = new Date();
      const hhmm = hhmmOf(now);
      const action = (prevValue === undefined || prevValue === "" || prevValue === null)
        ? "set"
        : "changed";
        const logMessage = `${hhmm} - ${camelCaseToTitle(field)} ${action} to ${newValue}.`;

      // Add log entry to the call's log
      const updatedCall = {
        ...call,
        [field]: newValue,
        log: [
          ...(call.log || []),
          { timestamp: now.getTime(), message: logMessage }
        ]
      };

      // Update the calls array
      const updatedCalls = event?.calls.map(c => c.id === callId ? updatedCall : c);

      await updateEvent({ calls: updatedCalls });
    } else {
      // If no change, just update the value (optional)
      await handleCallUpdate(callId, { [field]: newValue });
    }

    setEditingCell(null);
  }

  function notifyPostAssignmentChange(reason: string, details: Record<string, unknown>) {
    console.log("Post Assignment Change Notification Triggered", new Date().toLocaleTimeString(), "Reason:", reason, details);
    // Play sound
    const audio = new Audio('/alert.mp3'); // or use a URL
    audio.play();
  
    // Show toast notification
    toast.info("Reminder: Post Assignments are changing.", {
      position: "top-right",
      autoClose: 10000, // 10 seconds, or set as desired
      closeOnClick: true,
      pauseOnHover: true,
      draggable: true,
      transition: Slide,
    });
  }

  // Lite keeps the event only in this browser: clearing it, or offering to after an export, asks first.
  const { confirm: confirmLite, dialog: liteConfirmDialog } = useConfirmDialog();

  const deleteLiteEventHere = useCallback(async () => {
    if (!isLiteMode || !eventId) return;
    await liteStore.delete(eventId);
    toast.success('Deleted from this browser.');
    router.push('/lite');
  }, [isLiteMode, eventId, router, liteStore]);

  const handleExportSummaryCsv = useCallback(() => {
    if (!event) {
      toast.info('No summary logs to export yet.');
      return;
    }
    downloadTextFile(`${event.name || eventId || 'LiteEvent'}_Summary.csv`, buildLogSummaryCsv(event), 'text/csv;charset=utf-8;');
    if (isLiteMode) {
      confirmLite({
        title: 'Delete this event from this browser?',
        message:
          'The summary was downloaded. Lite keeps the event in this browser until you delete it. You can also delete it later from the Lite start page.',
        confirmLabel: 'Delete from this browser',
        blocking: true,
        onConfirm: deleteLiteEventHere,
      });
    }
  }, [event, eventId, isLiteMode, confirmLite, deleteLiteEventHere]);

  const handleClearLiteEvent = useCallback(() => {
    if (!isLiteMode || !eventId) return;
    confirmLite({
      title: 'Clear this event?',
      message: 'This deletes the event and all its logs from this browser. It can’t be recovered.',
      confirmLabel: 'Delete',
      blocking: true,
      onConfirm: deleteLiteEventHere,
    });
  }, [isLiteMode, eventId, confirmLite, deleteLiteEventHere]);

  // Ticks every 30s so the "ended by the 1-hour-no-activity backup" state
  // (a pure function of wall-clock time against the event's own End Time,
  // see src/lib/eventStatus.ts) is re-evaluated even when nothing about the
  // event itself has changed to trigger a re-render on its own.
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const eventEnded = useMemo(() => (event ? isEventEnded(event, nowTick) : false), [event, nowTick]);
  // Ended by the no-activity backstop rather than a dispatcher (a quiet hour past the end time): it can be resumed.
  const eventAutoEnded = useMemo(() => (event ? isEventAutoEnded(event, nowTick) : false), [event, nowTick]);
  const handleResumeEvent = useCallback(async () => {
    const entry = resumeLogEntry();
    await updateEvent(
      (current) => (current.ended ? {} : { eventLog: [...(current.eventLog || []), entry] }),
      { bypassEndedCheck: true, undoable: false }
    );
    setNowTick(Date.now());
  }, [updateEvent]);
  // The map draws every piece of the event's equipment, including ones still only in the venue's list (at their
  // default location) before anything has moved them.
  const mapEquipment = useMemo(
    () => (event ? materializeEquipment({ eventEquipment: event.eventEquipment, venue: event.venue }) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the equipment lists matter
    [event?.eventEquipment, event?.venue?.equipment]
  );

  // The map's pins: the event's posts. Its other locations are drawn small.
  const postNames = useMemo(() => new Set((event?.eventPosts ?? []).map(postName)), [event?.eventPosts]);

  // Only the event's creator or a site admin can end it.
  const canEndEvent = isLiteMode || isOrgAdmin || (!!user && !!event && event.userId === user.uid);

  const goToSummary = useCallback(() => {
    if (!eventId) return;
    router.push(`/events/${eventId}/summary`);
  }, [eventId, router]);

  const [showEndEventModal, setShowEndEventModal] = useState(false);

  const handleEndEvent = useCallback(async () => {
    if (!event || !eventId || !canEndEvent) return;

    const now = Date.now();
    // Packs close what they keep open (e.g. an MCI) in the same write.
    await updateEvent((current) => ({ ...endPatch(current, now), ended: true, endedAt: now }), { bypassEndedCheck: true });
    setShowEndEventModal(false);

    // Extension packs react (e.g. TAK closes the event's live tracking).
    if (!isLiteMode) {
      emit('event.ended', { eventId, event });
      void auditLog.record({ action: 'event.end', eventId, target: event.name });
    }

    if (!isLiteMode) {
      window.dispatchEvent(new CustomEvent('dispatch-event-ended'));
    }

    goToSummary();
  }, [event, eventId, canEndEvent, updateEvent, isLiteMode, goToSummary]);

  const [showPostingSchedule, setShowPostingSchedule] = useState(false);
  const [showEventSummary, setShowEventSummary] = useState(false);

  useEffect(() => {
    const openPosting = () => setShowPostingSchedule(true);
    const openEventSummary = () => setShowEventSummary(true);
    const openEndEvent = () => {
      if (!canEndEvent) return;
      // Already ended (manually, or by the 1-hour-no-activity backup) — just
      // take them straight to the summary instead of asking again.
      if (eventEnded) {
        goToSummary();
        return;
      }
      setShowEndEventModal(true);
    };
    const openLiteClear = () => {
      void handleClearLiteEvent();
    };
    const openLiteExport = () => {
      handleExportSummaryCsv();
    };

    window.addEventListener('open-posting-schedule', openPosting);
    window.addEventListener('open-lite-clear-event', openLiteClear);
    window.addEventListener('open-lite-export-summary', openLiteExport);

    if (!isLiteMode) {
      window.addEventListener('open-event-summary', openEventSummary);
      window.addEventListener('open-end-event', openEndEvent);
    }

    return () => {
      window.removeEventListener('open-posting-schedule', openPosting);
      window.removeEventListener('open-lite-clear-event', openLiteClear);
      window.removeEventListener('open-lite-export-summary', openLiteExport);

      if (!isLiteMode) {
        window.removeEventListener('open-event-summary', openEventSummary);
        window.removeEventListener('open-end-event', openEndEvent);
      }
    };
  }, [isLiteMode, handleClearLiteEvent, handleExportSummaryCsv, eventEnded, goToSummary, canEndEvent]);

  useEffect(() => {
    if (isLiteMode) return;

    if (ready && !user) {
      // Store the current path for redirect after login
      sessionStorage.setItem('redirectPath', `/events/${eventId}/dispatch`);
      router.push('/?login=true&error=auth');
    }
  }, [user, ready, router, eventId, isLiteMode]);

  // Auto-activates the manual surge toggle when the automatic percent-on-calls
  // threshold (surgeLimitPercent) is first crossed. Edge-triggered off a ref
  // rather than continuously synced, so a dispatcher who manually turns the
  // surge back off isn't immediately re-flipped while the team is still above
  // threshold — only a fresh crossing (drop below, then rise above again)
  // re-triggers it.
  const wasAboveSurgeThresholdRef = useRef(false);
  useEffect(() => {
    if (!event || isEventEnded(event)) return;
    const summary = getTeamAvailabilitySummary(event);
    const threshold = getSurgeLimitPercent(event);
    const aboveThreshold = isSurging(summary.percentOnCalls, threshold);

    if (aboveThreshold && !wasAboveSurgeThresholdRef.current && !event.manualSurgeActive) {
      // Functional form reads the transaction's live snapshot rather than this
      // closure's possibly-stale `event`, so a surge someone else just started
      // (or that this effect itself already started a moment ago) never gets
      // its start time clobbered by a second, redundant Date.now().
      // Automatic alerts stay off while an extension pack mutes them (e.g. during an MCI).
      updateEvent((current) =>
        current.manualSurgeActive || alertsMuted(current) ? {} : surgeStarted(current, Date.now())
      );
    }
    wasAboveSurgeThresholdRef.current = aboveThreshold;
  }, [event, updateEvent]);

  // Same auto-activation, for the combined calls+clinic pending-transport
  // count crossing its own configurable threshold.
  const wasPendingTransportAboveThresholdRef = useRef(false);
  useEffect(() => {
    if (!event || isEventEnded(event)) return;
    const aboveThreshold = pendingTransportCount >= getPendingTransportSurgeThreshold(event);

    if (aboveThreshold && !wasPendingTransportAboveThresholdRef.current && !event.manualSurgeActive) {
      updateEvent((current) =>
        current.manualSurgeActive || alertsMuted(current) ? {} : surgeStarted(current, Date.now())
      );
    }
    wasPendingTransportAboveThresholdRef.current = aboveThreshold;
  }, [event, pendingTransportCount, updateEvent]);

  // Same auto-activation again, for the unassigned-call-time threshold —
  // polls wall-clock time (rather than reacting to `event` changes) since
  // nothing about a Pending call's own data changes while it waits, same
  // reasoning as the toast alarm earlier in this file. Independent of the
  // Pending chip's own fixed 1-minute blink animation (PendingCallChip),
  // which always fires regardless of this configurable threshold.
  const wasUnassignedCallAboveThresholdRef = useRef(false);
  useEffect(() => {
    const interval = setInterval(() => {
      const currentEvent = eventRef.current;
      if (!currentEvent || isEventEnded(currentEvent)) return;
      const alarmMs = getUnassignedCallSurgeSeconds(currentEvent) * 1000;
      const aboveThreshold = (currentEvent.calls || []).some(c => {
        if (c.status !== 'Pending') return false;
        const createdAt = c.log?.[0]?.timestamp;
        return !!createdAt && Date.now() - createdAt >= alarmMs;
      });

      if (aboveThreshold && !wasUnassignedCallAboveThresholdRef.current && !currentEvent.manualSurgeActive) {
        updateEvent((current) =>
          current.manualSurgeActive || alertsMuted(current) ? {} : surgeStarted(current, Date.now())
        );
      }
      wasUnassignedCallAboveThresholdRef.current = aboveThreshold;
    }, 5000);
    return () => clearInterval(interval);
  }, [updateEvent]);

  // Keeps the mobile Clinic tab's selected clinic valid as `event.clinics`
  // is added to (new venue posts flagged as clinics) or the selection is
  // stale from a previous event.
  useEffect(() => {
    const currentClinics = getEventClinics(event?.clinics);
    if (!currentClinics.some(c => c.id === mobileSelectedClinicId)) {
      setMobileSelectedClinicId(currentClinics[0]?.id ?? '');
    }
  }, [event?.clinics, mobileSelectedClinicId]);

  // Extension packs (src/extensions): their contributions to this render, shared with every part of the page.
  const host: DispatchHost = {
    eventId,
    event: event ?? PLACEHOLDER_EVENT,
    uid: user?.uid,
    isLite: isLiteMode,
    isMobile,
    isOwner: !!user && event?.userId === user.uid,
    venueLayers: event ? getEventVenueLayers(event) : [],
    t,
    updateEvent,
    setLocalEvent: setEvent,
    showTab: showRightTab,
    unitTracking,
    setUnitTracking,
    trackedUnits: () => trackedUnitsRef.current,
    setUnitStatus: async (unitName, status, detail) => {
      const staff = event?.staff.find((s) => s.team === unitName);
      if (staff) return handleStatusChange(staff, status, detail);
      const sup = event?.supervisor?.find((s) => s.team === unitName);
      if (sup) handleSupervisorStatusChange(sup as unknown as Staff, status, detail);
    },
  };
  const extras = mergeDispatch(useDispatchContributions(host));
  extrasRef.current = extras;
  // Tabs that open themselves do so once (a full-screen URL wins).
  useEffect(() => {
    if (autoOpenSuppressed.current) return;
    for (const tab of extras.tabs) {
      if (!tab.autoOpen || autoOpenedTabs.current.has(tab.id)) continue;
      autoOpenedTabs.current.add(tab.id);
      showRightTab(tab.id);
    }
  });

  // Return early if auth is not ready or user is not authenticated
  if (!isLiteMode && !ready) {
    return <LoadingScreen label="Loading…" />;
  }

  if (!isLiteMode && !user) {
    return (
      <div className="w-full bg-surface-deepest min-h-[calc(100vh-72px)] flex items-center justify-center">
        <div className="text-surface-light">Redirecting...</div>
      </div>
    );
  }

  const handleRowClick = (e: React.MouseEvent, id: string) => {
    if (!isRowToggleClick(e)) return;
    setOpenCallId(openCallId === id ? null : id);
  };

  // function getPostKey(post: Post): string {
  //   return typeof post === 'string' ? post : post.name;
  // }

  // Handler reserved for interactive map marker moves; keep defined for future use
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const handleTeamMarkerMove = async (teamName: string, newX: number, newY: number) => {
    if (!event) return;
    // Find the team's current post object
    const team = event.staff.find(t => t.team === teamName);
    if (!team) return;
    // Find the post object for the team's location
    const postIdx = event.eventPosts.findIndex(p => (typeof p === 'string' ? p : p.name) === team.location);
    if (postIdx === -1) return;

    // Update the post's coordinates
    const posts = [...event.eventPosts];
    if (typeof posts[postIdx] === 'object') {
      posts[postIdx] = { ...posts[postIdx], x: newX, y: newY };
    }

    await updateEvent({
      venue: {
        ...event.venue,
        posts,
      }
    });
  };

  // Handler reserved for interactive equipment marker moves; keep defined for future use
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const handleEquipmentMarkerMove = async (equipmentId: string, newX: number, newY: number) => {
    if (!event) return;
    
    // Find the equipment in eventEquipment array
    const equipment = event.eventEquipment?.find(eq => eq.id === equipmentId);
    if (!equipment) return;

    // Find the post object for equipment's current location
    const postIndex = event.eventPosts?.findIndex(p => 
      (typeof p === 'string' ? p : p.name) === equipment.location
    );
    
    if (postIndex === -1 || !event.eventPosts) {
      // No matching post found, equipment might not have a valid location
      console.warn(`No post found for equipment ${equipment.name} at location ${equipment.location}`);
      return;
    }

    // Update the post's coordinates
    const updatedPosts = [...event.eventPosts];
    if (typeof updatedPosts[postIndex] === 'object') {
      updatedPosts[postIndex] = { 
        ...updatedPosts[postIndex], 
        x: newX, 
        y: newY 
      };
    }

    // Save updated posts to the event
    await updateEvent({
      eventPosts: updatedPosts
    });
  };

  if (!event && noCopy && !connected) {
    return (
      <main className="mx-auto max-w-xl px-6 py-16 text-surface-light" data-testid="no-saved-copy">
        <h1 className="text-2xl font-semibold">No connection</h1>
        <p className="mt-2 text-surface-light/70">This event isn&apos;t saved on this computer. It opens as soon as the connection is back.</p>
      </main>
    );
  }
  if (!event) return <LoadingScreen label="Loading event…" />;

  const resolvedCallStatuses = RESOLVED_CALL_STATUSES;

  // A call's "primary" team status, mirroring the same Transporting > On Scene
  // priority used for the table row tint (getRowStatusClass) so a call with
  // teams in more than one status isn't double-counted across insight tiles.
  const getCallPrimaryStatus = (call: Call): 'Pending' | 'Transporting' | 'On Scene' | 'Other' => {
    if (!Array.isArray(call.assignedTeam) || call.assignedTeam.length === 0) return 'Pending';
    const statuses = call.assignedTeam
      .map(team => (event ? findUnit(event, team)?.status : undefined))
      .filter((status): status is string => status !== undefined);
    if (statuses.includes('Transporting')) return 'Transporting';
    if (statuses.includes('On Scene')) return 'On Scene';
    return 'Other';
  };

  // Venue-designated clinics, falling back to a single default "Clinic" for
  // events created before multi-clinic support existed.
  const clinics: Clinic[] = getEventClinics(event.clinics);
  const mobileClinicId = clinics.some(c => c.id === mobileSelectedClinicId) ? mobileSelectedClinicId : (clinics[0]?.id ?? '');

  // Layers shown on the Map tab: the venue's own multi-layer array when
  // present, falling back to a single synthetic layer built from the
  // venue's legacy single mapUrl/eventPosts for venues saved before layers
  // existed. Shared with the post-event summary page's zone breakdown via
  // getEventVenueLayers, so both resolve a call's zone(s) identically.
  const venueLayers: Layer[] = getEventVenueLayers(event);

  // Live tracking on the map: an extension pack's overlay (e.g. TAK), or in training the scripted feed's chrome.
  const takOverlay: MapOverlay | undefined =
    extras.mapOverlay ??
    (event.mapMode === 'tak' && isLiteMode && liteTracking
      // Training: a scripted feed stands in for live tracking (src/training/trackingFeed.ts); same positions shape, no server.
      ? {
          unitTracking: unitTracking ?? { positions: {}, alignments: {} },
          chrome: typeof liteTracking.chrome === 'function' ? liteTracking.chrome({ event, layers: venueLayers, tracking: unitTracking }) : liteTracking.chrome,
        }
      : undefined);


  // The Map tab only makes sense once an image actually exists to show —
  // a venue with no map uploaded to any layer gets no tab, same rule the
  // navbar used for its old "Venue Map" shortcut.
  const hasVenueMapImage = venueLayers.some((layer) => !!layer.mapUrl || isGeoLayer(layer));

  // Every post name actually placeable on the map (has x/y coordinates) —
  // plain string posts and free-text locations (Roaming, In Clinic, a typed
  // custom value) have nowhere to be pinned, so a team/supervisor/equipment
  // card's "view on map" button is disabled unless its location is in here.
  const knownMapLocations = new Set(
    venueLayers.flatMap((layer) =>
      (layer.posts || []).filter((post) => isPlacedPost(post, layer)).map((post) => (typeof post === 'string' ? post : post.name))
    )
  );

  // Calls delivered before per-clinic routing existed (or with no clinicId set) all
  // land in the first/default clinic, so nothing gets silently hidden or duplicated.
  const getClinicCalls = (clinicId: string) => (event.calls || []).filter(
    call => call.status === 'Delivered' && (clinics.length <= 1 || (call.clinicId ?? clinics[0]?.id) === clinicId)
  );

  const getClinicInsightCounts = (clinicId: string) => {
    const calls = getClinicCalls(clinicId);
    return {
      totalPatients: calls.length,
      // Matches the tab label's count exactly: unresolved means no outcome set yet.
      totalInClinic: calls.filter(c => !c.outcome).length,
      totalTransported: calls.filter(c => c.outcome === 'Transported').length,
      totalPendingTransport: calls.filter(c => c.outcome === 'Pending Transport').length,
    };
  };

  // Dispatch zones, derived from the venue's dispatch-zone-flagged areas —
  // empty for events with none, unlike clinics there's no single-default
  // fallback since "All Calls" already covers every call.
  const dispatchZones: DispatchZone[] = getEventDispatchZones(event.dispatchZones);

  // A call belongs to a zone purely by geometry — whether its location's
  // post falls inside that zone's polygon on the venue map — never by a
  // manually assigned field, so redrawing a zone's shape re-routes existing
  // calls automatically instead of orphaning them.
  //
  // The Calls tab is scoped by `zoneIds`, the callZoneFilter selection
  // (still a Set even for a single zone, since the dropdown is multi-select)
  // — the 'all' sentinel means unfiltered, otherwise a call counts if it
  // falls in ANY of the selected zones.
  const getCallsForZoneSelection = (zoneIds: Set<string>) => {
    if (zoneIds.has('all')) return event.calls || [];
    return (event.calls || []).filter(call =>
      getCallZoneIds(call, venueLayers).some(id => zoneIds.has(id))
    );
  };

  const getActiveCallsForZoneSelection = (zoneIds: Set<string>) =>
    getCallsForZoneSelection(zoneIds).filter(call => !resolvedCallStatuses.includes(call.status));

  const getInsightCountsForZoneSelection = (zoneIds: Set<string>) => {
    const calls = getCallsForZoneSelection(zoneIds);
    const active = getActiveCallsForZoneSelection(zoneIds);
    return {
      total: calls.length,
      active: active.length,
      pending: active.filter(call => getCallPrimaryStatus(call) === 'Pending').length,
      onScene: active.filter(call => getCallPrimaryStatus(call) === 'On Scene').length,
      transporting: active.filter(call => getCallPrimaryStatus(call) === 'Transporting').length,
    };
  };

  // The label shown on the single Calls tab and in the zone-filter
  // dropdown's trigger — "All Calls" when unfiltered, the zone's own name
  // for exactly one selected zone, or a joined list for several.
  const callZoneFilterLabel = callZoneFilter.has('all')
    ? t('All Calls')
    : dispatchZones
        .filter(zone => callZoneFilter.has(zone.id))
        .map(zone => zone.name)
        .join(', ') || t('All Calls');
  // An empty Calls list names the zone it's filtered to.
  const callsEmptyText = callZoneFilter.has('all') ? t('No active calls') : `${t('No active calls in')} ${callZoneFilterLabel}`;

  // Shared by the desktop dropdown and the mobile Select — "All Calls" is
  // exclusive with every zone: picking it clears any zone selection,
  // picking a zone drops "All Calls" and multi-selects normally, and
  // clearing the last selected zone falls back to "All Calls" so the
  // filter can never end up selecting nothing. Returns true when "All
  // Calls" was the option just picked, so the desktop dropdown (which
  // otherwise stays open for repeated zone picks) knows to close itself.
  const applyCallZoneSelectionChange = (keys: 'all' | Iterable<React.Key>): boolean => {
    // The listbox's own "select all" (e.g. Ctrl+A) isn't exposed anywhere
    // in this menu's UI, but the type allows for it — treat it as if every
    // zone (not the "All Calls" sentinel) were picked individually.
    const newSelection = keys === 'all'
      ? new Set(dispatchZones.map(zone => zone.id))
      : new Set(Array.from(keys, String));
    const addedKeys = Array.from(newSelection).filter((key) => !callZoneFilter.has(key));

    if (addedKeys.includes('all')) {
      setCallZoneFilter(new Set(['all']));
      return true;
    }
    if (addedKeys.length > 0) {
      const base = callZoneFilter.has('all') ? new Set<string>() : new Set(callZoneFilter);
      addedKeys.forEach((key) => base.add(key));
      setCallZoneFilter(base);
      return false;
    }
    // Nothing added, only a zone removed — fall back to "All Calls" if
    // that emptied the selection.
    setCallZoneFilter(newSelection.size > 0 ? newSelection : new Set(['all']));
    return false;
  };

  const handleToggleSurge = async () => {
    if (event.manualSurgeActive) {
      if (!window.confirm(t('Are you sure you want to disable surge?'))) return;
      await updateEvent((current) =>
        current.manualSurgeActive ? surgeEnded(current, Date.now()) : {}
      );
    } else {
      if (!window.confirm(t('Are you sure you want to enable surge?'))) return;
      // Functional form: if a surge was already started (by the auto-trigger
      // effect or another dispatcher) between this click and the transaction
      // running, keep its original start time instead of overwriting it.
      await updateEvent((current) =>
        current.manualSurgeActive ? {} : surgeStarted(current, Date.now())
      );
    }
  };

  const handleDeleteCall = async (callId: string) => {
    if (!event) return;

    // Filter out the call to delete it
    const updatedCalls = event.calls.filter(call => call.id !== callId);

    await updateEvent({ calls: updatedCalls });
    setContextMenu(null);
  };

  // Props shared by the desktop sidebar and mobile tab copies of each list.
  const sharedTeamListProps = {
    event,
    callDisplayNumberMap,
    teamTimers,
    updateEvent,
    cardViewMode,
    hasVenueMap: hasVenueMapImage,
    knownMapLocations,
    unitTracking: event.mapMode === 'tak' ? unitTracking : null,
    onRefreshTeamPost: refreshTeamFromSchedule,
    onNewCall: (teamName: string) => openAddCallModal({ assignedTeam: teamName }),
    sortMode: teamSortMode,
  };
  const teamListProps: TeamListProps = {
    ...sharedTeamListProps,
    onStatusChange: handleStatusChange,
    onLocationChange: handleLocationChange,
    onEditTeam: handleEditTeam,
    onDeleteTeam: handleDeleteTeam,
    onViewOnMap: viewTeamOnMap,
    // On a TAK event with a posting schedule, each team's posts are listed and edited in its card (D66).
    onPostAssignment: event.mapMode === 'tak' && (event.postingTimes || []).length > 0 ? handlePostAssignment : undefined,
  };
  const supervisorListProps: SupervisorListProps = {
    ...sharedTeamListProps,
    onStatusChange: handleSupervisorStatusChange,
    onLocationChange: handleSupervisorLocationChange,
    onEditSupervisor: handleEditSupervisor,
    onDeleteSupervisor: handleDeleteSupervisor,
    onViewOnMap: viewSupervisorOnMap,
  };
  const equipmentListProps: EquipmentListProps = {
    event,
    sortMode: teamSortMode,
    items: getEquipmentItems(),
    updateEvent,
    hasVenueMap: hasVenueMapImage,
    knownMapLocations,
    onStatusChange: handleEquipmentStatusChange,
    onLocationChange: handleEquipmentLocationChange,
    onMarkReady: handleEquipmentMarkReady,
    onPickedUp: handleEquipmentPickedUp,
    onDelete: handleEquipmentDelete,
    onViewOnMap: viewEquipmentOnMap,
    unitTracked: (unitName: string) => event.mapMode === 'tak' && !!unitTracking?.positions[unitName],
    equipmentTracked: (equipmentName: string) => event.mapMode === 'tak' && !!unitTracking?.equipmentPositions?.[equipmentName],
    arrivals,
    onConfirmArrival: confirmArrival,
    onDismissArrival: dismissArrival,
  };
  const vehicleListProps: VehicleListProps = {
    event,
    onLocationChange: handleVehicleLocationChange,
    onEquipmentChange: handleVehicleEquipmentChange,
    onDelete: handleVehicleDelete,
  };

  // The Log view (left panel on desktop, under Teams on mobile), and its filter in the panel header.
  const renderEventLog = () => <EventLog event={event} filter={logFilter} />;
  const renderLogFilter = () => <EventLogFilterButton filter={logFilter} onChange={setLogFilter} />;

  // Plain render function (not a component) so the toolbar keeps its
  // identity across renders — see dispatchcontrols.tsx.
  const renderTeamActions = (selectedTab: LeftPanelTab) => (
    <TeamActionButtonGroup
      selectedTab={selectedTab}
      onAddTeam={handleAddNewTeam}
      onAddSupervisor={handleAddNewSupervisor}
      onAddEquipment={handleAddNewEquipment}
      onAddVehicle={vehiclesOn ? () => setShowAddVehicleModal(true) : undefined}
      onRefreshPosts={refreshAllPostsFromSchedule}
      hasPostingTimes={(event.postingTimes?.length ?? 0) > 0}
      cardViewMode={cardViewMode}
      onCardViewModeChange={setCardViewMode}
      teamSortMode={teamSortMode}
      onTeamSortModeChange={setTeamSortMode}
    />
  );

  // Rendered once, above the mobile <Tabs>, inside the same sticky container
  // as AvailabilitySurgeStrip — sharing one sticky box with the availability
  // strip means there's no gap between them for scrolling cards to peek
  // through, unlike two independently-offset sticky elements would have.
  const renderMobileTabHeader = () => {
    if (mobileActiveTab === 'teams') {
      return (
        <>
          <Select
            data-testid="mobile-teams-subtab"
            selectedKeys={[mobileTeamsSubTab]}
            onSelectionChange={(keys) => {
              const selected = Array.from(keys)[0] as 'teams' | 'supervisors' | 'log';
              if (selected) setMobileTeamsSubTab(selected);
            }}
            aria-label="Select teams or supervisors"
            className="w-auto min-w-[160px]"
            classNames={{
              trigger: "bg-surface-deep border border-surface-liner rounded-lg hover:bg-surface-liner h-10 min-h-10",
              value: "text-surface-light",
              popoverContent: "bg-surface-deep border-surface-liner",
            }}
          >
            <SelectItem key="teams">{t('Teams')}</SelectItem>
            <SelectItem key="supervisors">{t('Supervisors')}</SelectItem>
            <SelectItem key="log">{t('Log')}</SelectItem>
          </Select>
          {mobileTeamsSubTab === 'log' ? renderLogFilter() : renderTeamActions(mobileTeamsSubTab)}
        </>
      );
    }
    if (mobileActiveTab === 'equipment') {
      return (
        <>
          {vehiclesOn ? (
            <Select
              data-testid="mobile-equipment-subtab"
              selectedKeys={[mobileEquipmentSubTab]}
              onSelectionChange={(keys) => {
                const selected = Array.from(keys)[0] as 'equipment' | 'vehicles';
                if (selected) setMobileEquipmentSubTab(selected);
              }}
              aria-label="Select equipment or vehicles"
              className="w-auto min-w-[160px]"
              classNames={{
                trigger: "bg-surface-deep border border-surface-liner rounded-lg hover:bg-surface-liner h-10 min-h-10",
                value: "text-surface-light",
                popoverContent: "bg-surface-deep border-surface-liner",
              }}
            >
              <SelectItem key="equipment">{t('Equipment')}</SelectItem>
              <SelectItem key="vehicles">{t('Vehicles')}</SelectItem>
            </Select>
          ) : (
            <h2 className="text-xl font-bold text-surface-light">{t('Equipment')}</h2>
          )}
          {renderTeamActions(mobileEquipmentSubTab)}
        </>
      );
    }
    if (mobileActiveTab === 'calls') {
      return (
        <>
          {dispatchZones.length > 1 ? (
            <Select
              selectedKeys={callZoneFilter}
              selectionMode="multiple"
              onSelectionChange={(keys) => applyCallZoneSelectionChange(keys)}
              aria-label={t('Filter by zone')}
              className="w-auto min-w-[160px]"
              classNames={{
                trigger: "bg-surface-deep border border-surface-liner rounded-lg hover:bg-surface-liner h-10 min-h-10",
                value: "text-surface-light",
                popoverContent: "bg-surface-deep border-surface-liner",
              }}
            >
              <SelectItem key="all" className={callZoneFilter.has('all') ? 'font-semibold' : ''}>
                {t('All Calls')}
              </SelectItem>
              <>
                {dispatchZones.map((zone) => (
                  <SelectItem key={zone.id} className={callZoneFilter.has('all') ? 'opacity-50' : ''}>
                    {zone.name}
                  </SelectItem>
                ))}
              </>
            </Select>
          ) : (
            <h2 className="text-xl font-bold text-surface-light">{t('Calls')}</h2>
          )}
          <div className="flex items-center gap-1.5">
            <CallSortButton large sortMode={callSortMode} onSortModeChange={setCallSortMode} />
            <Tooltip content={t('Add Call')} placement="top">
              {/* Same pill treatment as TeamActionButtonGroup (p-1 + a
                  transparent inner button) so this single-button header
                  matches that triple-button one in total height. */}
              <div className="p-1 rounded-full bg-surface-deep border border-surface-liner">
                <Button
                  size="sm"
                  variant="flat"
                  className="rounded-full bg-transparent hover:bg-surface-liner text-base"
                  aria-label={t('Add Call')}
                  onPress={() => openAddCallModal()}
                  data-testid="mobile-add-call"
                >
                  {t('Add Call')}
                </Button>
              </div>
            </Tooltip>
          </div>
        </>
      );
    }
    if (mobileActiveTab === 'clinic') {
      return (
        <>
          {clinics.length > 1 ? (
            <Select
              selectedKeys={mobileClinicId ? [mobileClinicId] : []}
              onSelectionChange={(keys) => {
                const selected = Array.from(keys)[0] as string;
                if (selected) setMobileSelectedClinicId(selected);
              }}
              aria-label="Select clinic"
              className="w-auto min-w-[160px]"
              classNames={{
                trigger: "bg-surface-deep border border-surface-liner rounded-lg hover:bg-surface-liner h-10 min-h-10",
                value: "text-surface-light",
                popoverContent: "bg-surface-deep border-surface-liner",
              }}
            >
              {clinics.map((clinic) => (
                <SelectItem key={clinic.id}>{clinic.name}</SelectItem>
              ))}
            </Select>
          ) : (
            <h2 className="text-xl font-bold text-surface-light">{clinics[0]?.name ?? t('Clinic')}</h2>
          )}
          <Tooltip content={t('Add Patient')} placement="top">
            {/* Same pill treatment as TeamActionButtonGroup (p-1 + a
                transparent inner button) so this single-button header
                matches that triple-button one in total height. */}
            <div className="p-1 rounded-full bg-surface-deep border border-surface-liner">
              <Button
                size="sm"
                variant="flat"
                className="rounded-full bg-transparent hover:bg-surface-liner text-base"
                aria-label={t('Add patient (mobile)')}
                onPress={() => setShowQuickClinicCallForm(true)}
              >
                {t('Add Patient')}
              </Button>
            </div>
          </Tooltip>
        </>
      );
    }
    return null;
  };

  const renderMobileCallCard = (call: Call) => (
    <CallTrackingCard
      unitTracking={unitTracking}
      key={call.id}
      call={call}
      callDisplayNumber={callDisplayNumberMap.get(call.id) || 0}
      event={event}
      onLocationChange={async (callId, newLocation) => {
        const callToUpdate = event.calls.find(c => c.id === callId);
        if (!callToUpdate) return;

        const now = new Date();
        const hhmm = hhmmOf(now);
        const updatedCall = {
          ...callToUpdate,
          location: newLocation,
          log: [...(callToUpdate.log || []), { timestamp: now.getTime(), message: `${hhmm} - Location changed to ${newLocation}.` }]
        };
        const updatedCalls = event.calls.map(c => c.id === callId ? updatedCall : c);
        await updateEvent({ calls: updatedCalls });
      }}
      onAgeSexChange={async (callId, ageSexValue) => {
        const callToUpdate = event.calls.find(c => c.id === callId);
        if (!callToUpdate) return;

        const { age, gender } = parseAgeSex(ageSexValue);
        const newAge = age || '';
        const newGender = gender || '';

        const now = new Date();
        const hhmm = hhmmOf(now);
        const updatedCall = {
          ...callToUpdate,
          age: newAge,
          gender: newGender,
          log: [...(callToUpdate.log || []), { timestamp: now.getTime(), message: `${hhmm} - Age/Sex set to ${formatAgeSex(newAge, newGender) || 'N/A'}.` }]
        };
        const updatedCalls = event.calls.map(c => c.id === callId ? updatedCall : c);
        await updateEvent({ calls: updatedCalls });
      }}
      onChiefComplaintChange={async (callId, newChiefComplaint) => {
        const callToUpdate = event.calls.find(c => c.id === callId);
        if (!callToUpdate) return;

        const now = new Date();
        const hhmm = hhmmOf(now);
        const updatedCall = {
          ...callToUpdate,
          chiefComplaint: newChiefComplaint,
          log: [...(callToUpdate.log || []), { timestamp: now.getTime(), message: `${hhmm} - Chief Complaint changed to ${newChiefComplaint}.` }]
        };
        const updatedCalls = event.calls.map(c => c.id === callId ? updatedCall : c);
        await updateEvent({ calls: updatedCalls });
      }}
      onRemoveTeamFromCall={handleRemoveTeamFromCall}
      onAddTeamToCall={handleAddTeamToCall}
      handleTeamStatusChange={handleTeamStatusChange}
      onTransportToAmbulance={openCallTransportUnitModal}
      handleRevertDetachment={handleRevertDetachment}
      handleMarkDuplicate={handleMarkDuplicate}
      handleTogglePriority={handleTogglePriorityFromMenu}
      handleTogglePin={handleTogglePin}
      handleDeleteCall={handleDeleteCall}
      formatAgeSex={formatAgeSex}
      teamStatusMap={teamStatusMap}
      updateEvent={updateEvent}
    />
  );

  const renderMobileClinicCard = (call: Call) => (
    <ClinicTrackingCard
      key={call.id}
      call={call}
      callDisplayNumber={callDisplayNumberMap.get(call.id) || 0}
      event={event}
      onLocationChange={async (callId, newLocation) => {
        const callToUpdate = event.calls.find(c => c.id === callId);
        if (!callToUpdate) return;

        const now = new Date();
        const hhmm = hhmmOf(now);
        const updatedCall = {
          ...callToUpdate,
          location: newLocation,
          log: [...(callToUpdate.log || []), { timestamp: now.getTime(), message: `${hhmm} - Location changed to ${newLocation}.` }]
        };
        const updatedCalls = event.calls.map(c => c.id === callId ? updatedCall : c);
        await updateEvent({ calls: updatedCalls });
      }}
      onAgeSexChange={async (callId, ageSexValue) => {
        const callToUpdate = event.calls.find(c => c.id === callId);
        if (!callToUpdate) return;

        const { age, gender } = parseAgeSex(ageSexValue);
        const newAge = age || '';
        const newGender = gender || '';

        const now = new Date();
        const hhmm = hhmmOf(now);
        const updatedCall = {
          ...callToUpdate,
          age: newAge,
          gender: newGender,
          log: [...(callToUpdate.log || []), { timestamp: now.getTime(), message: `${hhmm} - Age/Sex set to ${formatAgeSex(newAge, newGender) || 'N/A'}.` }]
        };
        const updatedCalls = event.calls.map(c => c.id === callId ? updatedCall : c);
        await updateEvent({ calls: updatedCalls });
      }}
      onChiefComplaintChange={async (callId, newChiefComplaint) => {
        const callToUpdate = event.calls.find(c => c.id === callId);
        if (!callToUpdate) return;

        const now = new Date();
        const hhmm = hhmmOf(now);
        const updatedCall = {
          ...callToUpdate,
          chiefComplaint: newChiefComplaint,
          log: [...(callToUpdate.log || []), { timestamp: now.getTime(), message: `${hhmm} - Chief Complaint changed to ${newChiefComplaint}.` }]
        };
        const updatedCalls = event.calls.map(c => c.id === callId ? updatedCall : c);
        await updateEvent({ calls: updatedCalls });
      }}
      onOutcomeChange={handleClinicOutcomeChange}
      onRevertOutcome={handleRevertClinicOutcome}
      handleDeleteCall={handleDeleteCall}
      handleTogglePin={handleTogglePin}
      formatAgeSex={formatAgeSex}
      updateEvent={updateEvent}
    />
  );


  // The desktop board's two sides, shared by the split layout and the full-screen (focus) view (#138).
  const rightTabLabel =
    selectedRightTab === 'map' ? t('Map')
    : extras.tabs.find((tab) => tab.id === selectedRightTab)?.label
      ?? clinics.find((c) => c.id === selectedRightTab)?.name ?? t('Calls');
  const desktopLeftPane = (
    <div className="h-full rounded-xl flex flex-col" data-testid="left-panel">
      {/* Header with Select and Action Buttons */}
      <div className="flex w-full justify-between items-center pt-2 pb-2 border-b border-surface-liner shrink-0">
        <Select
          selectedKeys={[selectedLeftTab]}
          onSelectionChange={(keys) => {
            const selected = Array.from(keys)[0] as string;
            setSelectedLeftTab(selected);
          }}
          aria-label="Select section"
          data-testid="left-panel-select"
          className="w-auto min-w-[180px]"
          classNames={{
            trigger: "bg-surface-deep border border-surface-liner rounded-full hover:bg-surface-liner h-10 min-h-10",
            value: "text-surface-light",
            popoverContent: "bg-surface-deep border-surface-liner",
          }}
        >
          {leftPanelTabs.map((tab) => (
            <SelectItem key={tab} data-testid={`left-panel-option-${tab}`}>{t(LEFT_PANEL_LABELS[tab])}</SelectItem>
          ))}
        </Select>

        <div className="flex items-center gap-1.5">
          {selectedLeftTab === 'log' ? renderLogFilter() : renderTeamActions(selectedLeftTab as LeftPanelTab)}
          {/* No full-screen button on this side; only a way out if a ?focus= link opened it full screen. */}
          {focusedPane === 'left' && (
            <FocusControls
              focused
              onToggle={() => toggleFocus('left')}
              size="md"
              label={t(LEFT_PANEL_LABELS[selectedLeftTab as LeftPanelTab] ?? 'Teams')}
            />
          )}
        </div>
      </div>

      {event && <div className="shrink-0">{extras.strip ?? <AvailabilitySurgeStrip event={event} />}</div>}

      {/* Content */}
      <div className="flex-1 min-h-0 overflow-auto scrollbar-hide">
        <div className="p-0 pb-16">

          {/* TEAMS CONTENT */}
          {selectedLeftTab === 'teams' && (
            <TeamList {...teamListProps} emptyText={t('No teams available')} />
          )}

          {/* SUPERVISORS CONTENT */}
          {selectedLeftTab === 'supervisors' && (
            <SupervisorList {...supervisorListProps} emptyText="No supervisors assigned" />
          )}

          {/* EQUIPMENT CONTENT */}
          {selectedLeftTab === 'equipment' && (
            <EquipmentList {...equipmentListProps} emptyText={t('No equipment configured')} />
          )}

          {/* VEHICLES CONTENT (only while vehicles are on) */}
          {selectedLeftTab === 'vehicles' && vehiclesOn && (
            <VehicleList {...vehicleListProps} emptyText={t('No vehicles configured')} />
          )}

          {/* LOG: every log and note in one timeline */}
          {selectedLeftTab === 'log' && renderEventLog()}

        </div>
      </div>
    </div>
  );

  const renderExtensionTab = (tab: (typeof extras.tabs)[number]) => {
    const button = (
      <PanelTab
        key={tab.id}
        active={selectedRightTab === tab.id}
        onSelect={() => setSelectedRightTab(tab.id)}
        aria-label={tab.icon ? tab.label : undefined}
        data-testid={tab.testId}
      >
        <span className="relative inline-flex items-center">
          {tab.icon ?? tab.label}
          {tab.badge}
        </span>
      </PanelTab>
    );
    // An icon tab names itself in the same tooltip as the Map tab (or shows the pack's own hover text).
    return tab.icon || tab.tooltip ? (
      <Tooltip key={tab.id} content={tab.tooltip ?? tab.label} placement="top">
        {button}
      </Tooltip>
    ) : (
      button
    );
  };
  const desktopRightPane = (
    <div className="h-full flex flex-col overflow-hidden pt-2 pb-2" data-testid="right-panel">
      <div className="w-full flex flex-col flex-1 min-h-0">
        <div className="relative z-0 mx-1.5 pb-0 flex items-start justify-between gap-1 h-10 shrink-0">
          <div className="flex flex-1 items-end gap-1 min-w-0">
            {extras.tabs.filter((tab) => !tab.placement || tab.placement === 'start').map(renderExtensionTab)}
            <PanelTab active={selectedRightTab === 'calls'} onSelect={() => setSelectedRightTab('calls')} data-testid="calls-tab-button">
              {dispatchZones.length > 0 ? callZoneFilterLabel : t('Calls')} ({getActiveCallsForZoneSelection(callZoneFilter).length})
            </PanelTab>

            {clinics.map((clinic) => (
              <PanelTab
                key={clinic.id}
                active={selectedRightTab === clinic.id}
                onSelect={() => setSelectedRightTab(clinic.id)}
                data-testid={`clinic-tab-${clinic.id}`}
              >
                {clinic.name} ({getClinicCalls(clinic.id).filter(c => !c.outcome).length})
              </PanelTab>
            ))}

            {hasVenueMapImage && (
              <Tooltip content={`${t('Map')} (Alt+M)`} placement="top">
                <PanelTab
                  active={selectedRightTab === 'map'}
                  onSelect={() => setSelectedRightTab('map')}
                  aria-label={t('Map')}
                  data-testid="map-tab-button"
                >
                  <MapIcon className="h-4 w-4" />
                </PanelTab>
              </Tooltip>
            )}
            {extras.tabs.filter((tab) => tab.placement === 'end').map(renderExtensionTab)}
            {extras.tabs.some((tab) => tab.placement === 'far') && <span className="flex-1" aria-hidden />}
            {extras.tabs.filter((tab) => tab.placement === 'far').map(renderExtensionTab)}
          </div>

          <div className="flex items-start gap-1.5 shrink-0">
            {extras.toolbar}
            <SurgeToggleButton
              active={!!event.manualSurgeActive}
              startedAt={event.manualSurgeStartedAt}
              onToggle={handleToggleSurge}
            />
            <FocusControls
              focused={focusedPane === 'right'}
              onToggle={() => toggleFocus('right')}
              onOpenWindow={() => openFocusWindow(selectedRightTab)}
              label={rightTabLabel}
            />
          </div>
        </div>

        {extras.tabs.map((tab) =>
          tab.id === selectedRightTab ? (
            <div key={tab.id} className="relative z-10 -mt-px mx-1.5 rounded-lg bg-surface-deep px-2.5 py-2 flex flex-col flex-1 min-h-0">
              {tab.render()}
            </div>
          ) : null
        )}

        {selectedRightTab === 'calls' && !isMobile && (() => {
          const zoneCounts = getInsightCountsForZoneSelection(callZoneFilter);
          const isAllCalls = callZoneFilter.has('all');
          return (
          <div className="relative z-10 -mt-px mx-1.5 rounded-lg bg-surface-deep px-2.5 py-2 flex flex-col flex-1 min-h-0">
            <div className="shrink-0 flex flex-col gap-2 pb-1">
              <div className="flex items-center justify-between py-1">
                <TrackingInsightsRow
                  items={[
                    { key: 'total', label: t('Total Calls Logged'), count: zoneCounts.total },
                    { key: 'active', label: t('Active'), count: zoneCounts.active },
                    { key: 'pending', label: t('Pending'), count: zoneCounts.pending, colorClass: 'text-surface-light' },
                    { key: 'onScene', label: t('On Scene'), count: zoneCounts.onScene, colorClass: 'text-status-red' },
                    { key: 'transporting', label: t('Transporting'), count: zoneCounts.transporting, colorClass: 'text-status-red' },
                  ]}
                />
                <div className="flex items-center gap-1.5">
                  {dispatchZones.length > 1 && (
                    <CallZoneFilterButton
                      label={callZoneFilterLabel}
                      zones={dispatchZones}
                      selection={callZoneFilter}
                      onSelectionChange={applyCallZoneSelectionChange}
                    />
                  )}
                  <CallSortButton sortMode={callSortMode} onSortModeChange={setCallSortMode} />
                  <Tooltip content={`${t('Add Call')} (Ctrl+Enter)`} placement="top">
                    <div>
                      <Button
                        size="sm"
                        variant="flat"
                        className="rounded-full bg-surface-deep border border-surface-liner hover:bg-surface-liner"
                        aria-label={t('Add Call')}
                        data-testid="add-call-button"
                        onPress={() => openAddCallModal()}
                      >
                        {t('Add Call')}
                      </Button>
                    </div>
                  </Tooltip>
                </div>
              </div>
            </div>

            <div className="flex-1 min-h-0">
              <CallTrackingTable
                unitTracking={unitTracking}
                event={event}
                filterCalls={isAllCalls ? undefined : (call) => getCallZoneIds(call, venueLayers).some(id => callZoneFilter.has(id))}
                emptyText={callsEmptyText}
                callDisplayNumberMap={callDisplayNumberMap}
                showResolvedCalls={showResolvedCalls}
                setShowResolvedCalls={setShowResolvedCalls}
                openCallId={openCallId}
                setOpenCallId={setOpenCallId}
                editingCell={editingCell}
                setEditingCell={setEditingCell}
                editValue={editValue}
                setEditValue={setEditValue}
                teamStatusMap={teamStatusMap}
                updateEvent={updateEvent}
                handleCellClick={handleCellClick}
                handleCellBlur={handleCellBlur}
                handleAgeSexBlur={handleAgeSexBlur}
                handleRowClick={handleRowClick}
                handleMarkDuplicate={handleMarkDuplicate}
                handleTogglePriorityFromMenu={handleTogglePriorityFromMenu}
                handleTogglePin={handleTogglePin}
                sortMode={callSortMode}
                handleDeleteCall={handleDeleteCall}
                handleTeamStatusChange={handleTeamStatusChange}
                onTransportToAmbulance={openCallTransportUnitModal}
                handleRemoveTeamFromCall={handleRemoveTeamFromCall}
                handleAddTeamToCall={handleAddTeamToCall}
                handleRevertDetachment={handleRevertDetachment}
                formatAgeSex={formatAgeSex}
              />
            </div>
          </div>
          );
        })()}

        {clinics.map((clinic) => selectedRightTab === clinic.id && !isMobile && (
          <div key={clinic.id} className="relative z-10 -mt-px mx-1.5 rounded-lg bg-surface-deep px-2.5 py-2 flex flex-col flex-1 min-h-0">
            <div className="shrink-0 flex flex-col gap-2 pb-1">
              <div className="flex items-center justify-between py-1">
                {(() => {
                  const clinicCounts = getClinicInsightCounts(clinic.id);
                  return (
                    <TrackingInsightsRow
                      items={[
                        { key: 'total', label: t('Total Patients'), count: clinicCounts.totalPatients },
                        { key: 'inClinic', label: t('In Clinic'), count: clinicCounts.totalInClinic, colorClass: 'text-status-blue' },
                        { key: 'transported', label: t('Transported'), count: clinicCounts.totalTransported, colorClass: 'text-status-green' },
                        { key: 'pendingTransport', label: t('Pending Transport'), count: clinicCounts.totalPendingTransport, colorClass: 'text-status-orange' },
                      ]}
                    />
                  );
                })()}
                <div className="flex items-center gap-2">
                  <Tooltip content={t('Add Patient')} placement="top">
                    <div>
                      <Button
                        size="sm"
                        variant="flat"
                        className="rounded-full bg-surface-deep border border-surface-liner hover:bg-surface-liner"
                        aria-label={t('Add Patient')}
                        data-testid="clinic-add-patient"
                        onPress={() => setShowQuickClinicCallForm(true)}
                      >
                        {t('Add Patient')}
                      </Button>
                    </div>
                  </Tooltip>
                </div>
              </div>
            </div>

            <div className="flex-1 min-h-0">
              <ClinicTrackingTable
                event={event}
                clinicId={clinic.id}
                clinics={clinics}
                callDisplayNumberMap={callDisplayNumberMap}
                showResolvedClinicCalls={showResolvedClinicCalls}
                setShowResolvedClinicCalls={setShowResolvedClinicCalls}
                openClinicCallId={openClinicCallId}
                setOpenClinicCallId={setOpenClinicCallId}
                editingCell={editingCell}
                setEditingCell={setEditingCell}
                editValue={editValue}
                setEditValue={setEditValue}
                updateEvent={updateEvent}
                handleCellClick={handleCellClick}
                handleCellBlur={handleCellBlur}
                handleAgeSexBlur={handleAgeSexBlur}
                onOutcomeChange={handleClinicOutcomeChange}
                onRevertOutcome={handleRevertClinicOutcome}
                handleTogglePin={handleTogglePin}
                getCallRowClass={getCallRowClass}
                formatAgeSex={formatAgeSex}
              />
            </div>
          </div>
        ))}

        {selectedRightTab === 'map' && !isMobile && hasVenueMapImage && (
          <div className="relative z-10 -mt-px mx-1.5 rounded-lg bg-surface-deep px-2.5 py-2 flex flex-col flex-1 min-h-0">
            <VenueMapTab
              layers={venueLayers}
              venueName={event?.venue?.name}
              staff={event.staff || []}
              supervisor={event.supervisor || []}
              equipment={mapEquipment}
              teamTimers={teamTimers}
              calls={event.calls || []}
              clinics={clinics}
              showPosts={hasPostingSchedule(event)}
              postNames={postNames}
              onAddCallAtPost={(location) => openAddCallModal({ location })}
              onAddCallForTeam={(assignedTeam) => openAddCallModal({ assignedTeam })}
              onAddCall={() => openAddCallModal()}
              onAddCallAtPoint={(locationPoint, location) => openAddCallModal({ location, locationPoint, locationSuggested: true })}
              focusTeamRequest={mapTeamFocusRequest}
              focusSupervisorRequest={mapSupervisorFocusRequest}
              focusEquipmentRequest={mapEquipmentFocusRequest}
              onTeamFocusHandled={() => setMapTeamFocusRequest(null)}
              onSupervisorFocusHandled={() => setMapSupervisorFocusRequest(null)}
              onEquipmentFocusHandled={() => setMapEquipmentFocusRequest(null)}
              overlay={takOverlay}
              onOpenCall={openCallFromMap}
              onOpenEquipment={openEquipmentFromMap}
              vehicles={eventVehicles(event)}
            />
          </div>
        )}
      </div>
    </div>
  );

  return (
    <DispatchVocabularyProvider terms={vocabularyTerms}>
    <DispatchExtrasProvider value={extras}>
      {extras.background}
      <ToastContainer
        theme="dark"
        toastClassName="!bg-surface-deep !border !border-surface-liner !rounded-2xl !text-surface-light !shadow-lg"
        progressClassName="!bg-accent"
      />
      {/* All your modals first - unchanged */}
      <QuickCallModal
        isOpen={showQuickCallForm}
        onClose={() => setShowQuickCallForm(false)}
        event={event}
        updateEvent={updateEvent}
        quickCall={quickCall}
        setQuickCall={setQuickCall}
        formatAgeSex={formatAgeSex}
        parseAgeSex={parseAgeSex}
        quickCallRef={quickCallRef}
      />
      <ClinicWalkupModal
        isOpen={showQuickClinicCallForm}
        onClose={() => setShowQuickClinicCallForm(false)}
        event={event}
        updateEvent={updateEvent}
        clinicCall={clinicCall}
        setClinicCall={setClinicCall}
        formatAgeSex={formatAgeSex}
        parseAgeSex={parseAgeSex}
        clinicId={isMobile ? mobileClinicId : (clinics.find(c => c.id === selectedRightTab)?.id || clinics[0]?.id)}
      />
      {extras.mounted}
      {extras.navbar.length > 0 && <NavbarSlotPortal>{extras.navbar}</NavbarSlotPortal>}
      <TransportUnitModal
        isOpen={showTransportUnitModal}
        onClose={() => {
          setShowTransportUnitModal(false);
          setTransportUnitCallId(null);
          setTransportUnitValue('');
        }}
        onSubmit={handleSubmitTransportUnit}
        value={transportUnitValue}
        onValueChange={setTransportUnitValue}
      />
      <TransportUnitModal
        isOpen={showCallTransportUnitModal}
        onClose={() => {
          setShowCallTransportUnitModal(false);
          setCallTransportUnitCallId(null);
          setCallTransportUnitTeam(null);
          setCallTransportUnitValue('');
        }}
        onSubmit={handleSubmitCallTransportUnit}
        value={callTransportUnitValue}
        onValueChange={setCallTransportUnitValue}
      />
      <AddTeamModal
        isOpen={showAddTeamModal}
        onClose={() => setShowAddTeamModal(false)}
        mode="create"
        existingTeamNames={allTeamNames}
        onSave={async (team) => {
          await handleSaveNewTeam(team);
          if (rosterAdmin && eventId && event && !isPracticeEvent(event)) void recordStaffed(eventId, team.members.map((m) => m.name));
        }}
        roles={LICENSES.map(name => ({ name, fullName: name }))}
        roster={roster}
      />
      <AddTeamModal
        isOpen={showEditTeamModal}
        onClose={() => {
          setShowEditTeamModal(false);
          setEditTeamOriginalName(null);
        }}
        mode="edit"
        submitLabelOverride="Save Changes"
        existingTeamNames={teamNamesExcludingEdited}
        initialTeam={editingTeam}
        onSave={async (team) => {
          await handleSaveEditedTeam(team);
          if (rosterAdmin && eventId && event && !isPracticeEvent(event)) void recordStaffed(eventId, team.members.map((m) => m.name));
        }}
        roles={LICENSES.map(name => ({ name, fullName: name }))}
        roster={roster}
      />
      <AddSupervisorModal
        isOpen={showAddSupervisorModal}
        onClose={() => setShowAddSupervisorModal(false)}
        mode="create"
        onSubmit={handleSaveNewSupervisor}
        teamName={teamName}
        setTeamName={setTeamName}
        existingNames={(event?.supervisor || []).map((s) => s.team)}
        memberName={memberName}
        setMemberName={setMemberName}
        memberCert={memberCert}
        setMemberCert={setMemberCert}
        roles={LICENSES.map(name => ({ name, fullName: name }))}
        roster={roster}
      />
      <AddSupervisorModal
        isOpen={showEditSupervisorModal}
        onClose={() => setShowEditSupervisorModal(false)}
        mode="edit"
        onSubmit={handleSaveEditedSupervisor}
        teamName={teamName}
        setTeamName={setTeamName}
        memberName={memberName}
        setMemberName={setMemberName}
        memberCert={memberCert}
        setMemberCert={setMemberCert}
        roles={LICENSES.map(name => ({ name, fullName: name }))}
        roster={roster}
      />
      <AddEquipmentModal
        isOpen={showAddEquipmentModal}
        onClose={() => setShowAddEquipmentModal(false)}
        onSubmit={(name, location) => handleAddTemporaryEquipment(name, location)}
        locations={[...(event?.venue?.posts || []).map(p => (typeof p === 'string' ? p : p.name)), ...eventVehicles(event).map(v => v.name)]}
      />
      <AddEquipmentModal
        noun="Vehicle"
        isOpen={showAddVehicleModal}
        onClose={() => setShowAddVehicleModal(false)}
        onSubmit={(name, location) => handleAddVehicle(name, location)}
        locations={[
          ...[...(event?.staff || []), ...(event?.supervisor || [])].map(u => u.team),
          ...(event?.venue?.posts || []).map(p => (typeof p === 'string' ? p : p.name)),
        ]}
      />
      <DebugModal
        isOpen={showDebugModal}
        onClose={() => setShowDebugModal(false)}
        onPopulate={handlePopulateTestData}
        onReset={handleResetAllStatuses}
        onClear={handleNuclearClear}
        event={event}
      />
      {/* Main Layout */}
      <main className={`relative w-full bg-surface-deepest ${focusedPane ? 'h-screen' : 'h-[calc(100vh-72px)]'}`}>
        <h1 className="sr-only">{event?.name || t('Dispatch')}</h1>
        {!isLiteMode && (
          <BoardStatus
            event={event}
            connected={connected}
            since={lostAt}
            waiting={outbox.items}
            refused={outbox.refused}
            unsafe={outbox.unsafe}
            signIn={signInToSend}
            appCopy={appCopy}
            layers={mapLayers}
            imagesSaved={mapImages.length ? imagesSaved : null}
            savedAt={savedAt}
            fromCopy={fromCopy}
            fullScreen={!!focusedPane}
            size={storedSize}
            onRetry={retryRefused}
            onDiscard={discardRefused}
          />
        )}
        {eventEnded && (
          // The whole screen, navbar (z-[300], its menu z-[350]) and mobile tab bar included: the event is over,
          // so the only ways on are its summary or home.
          <div className="fixed inset-0 z-[400] flex items-center justify-center bg-neutral-800/80 px-6 text-center backdrop-blur-sm" data-testid="event-ended-overlay">
            <div className="flex w-full max-w-md flex-col items-center gap-3 rounded-lg border border-surface-liner bg-surface-deep px-6 py-6 shadow-2xl">
            <p className="text-xl font-semibold text-surface-light">{t('This event has ended')}</p>
            <p className="text-sm text-surface-light/80 max-w-sm">
              {eventAutoEnded
                ? t('Its end time passed an hour ago with nothing logged since. Resume it if it is still running.')
                : t('Data collection is locked. Go to the Event Summary for a read-only record.')}
            </p>
            <div className="mt-1 flex flex-wrap justify-center gap-2">
              {eventAutoEnded && (
                <Button onPress={() => void handleResumeEvent()} className="bg-accent hover:bg-accent/90 text-accent-foreground" data-testid="event-ended-resume">
                  {t('Resume event')}
                </Button>
              )}
              <Button onPress={goToSummary} variant={eventAutoEnded ? 'flat' : 'solid'} className={eventAutoEnded ? 'text-surface-light' : 'bg-accent hover:bg-accent/90 text-accent-foreground'} data-testid="event-ended-summary">
                {t('Go to Event Summary')}
              </Button>
              <Button variant="flat" onPress={() => router.push('/')} className="text-surface-light" data-testid="event-ended-home">
                {t('Go to Home')}
              </Button>
            </div>
            </div>
          </div>
        )}
        <div className={`${focusedPane ? 'max-w-none' : 'max-w-[1750px]'} mx-auto px-2 sm:px-4 h-full`}>

          {isAdmin && (
            <button 
              onClick={() => setShowDebugModal(true)}
              className="flex items-center gap-2 px-3 py-1.5 bg-red-500/10 text-red-400 border border-red-500/50 rounded hover:bg-red-500 hover:text-surface-light transition-all text-sm font-bold"
            >
              <ShieldAlert className="w-4 h-4" />
              Debug View
            </button>
          )}
          
          {/* Desktop Layout - Left Sidebar with Select, Right Side with Calls & Clinic */}
          <div className="hidden lg:block h-full">
            {focusedPane ? (
              // Full screen (#138): one side fills the board, still with its own tabs.
              <div className="h-full" data-testid={`dispatch-focus-${focusedPane}`}>
                {focusedPane === 'left' ? desktopLeftPane : desktopRightPane}
              </div>
            ) : (
            <ResizablePanelGroup direction="horizontal" className="gap-2 h-full">
              
              {/* LEFT SIDEBAR - Select for Teams/Supervisors/Equipment */}
              <ResizablePanel defaultSize={25} minSize={20} maxSize={37}>
                {desktopLeftPane}
              </ResizablePanel>

              <ResizableHandle withHandle />

              {/* RIGHT SIDE - Calls and Clinic Tabs */}
              <ResizablePanel defaultSize={75} minSize={50}>
                {desktopRightPane}
              </ResizablePanel>
            </ResizablePanelGroup>
            )}
          </div>

          {/* Mobile/Tablet Layout - Bottom Tabs */}
          <div className="lg:hidden" data-testid="mobile-dispatch">
            {/* Below the navbar; pages without one (training) set --dispatch-sticky-top. */}
            <div className="sticky top-[var(--dispatch-sticky-top,3.5rem)] z-40 bg-surface-deepest">
              {event && (extras.strip ?? <AvailabilitySurgeStrip event={event} />)}
              {mobileActiveTab !== 'map' && (
                <div className="flex justify-between items-center py-2">
                  {renderMobileTabHeader()}
                </div>
              )}
            </div>
            <Tabs
              aria-label="Dispatch sections"
              placement="bottom"
              radius="none"
              selectedKey={mobileActiveTab}
              onSelectionChange={(key) => setMobileActiveTab(String(key))}
              classNames={{
                base: "w-full",
                tabList: "fixed bottom-0 left-0 right-0 w-full rounded-none bg-surface-deep border-t border-surface-light/10 z-50 gap-0",
                cursor: "rounded-none bg-surface-liner",
                tab: "h-16 rounded-none",
                tabContent: "text-surface-light group-data-[selected=true]:text-surface-light",
                panel: "pt-0"
              }}
            >
              {/* TEAMS TAB */}
              <Tab key="teams" title={<Users className="h-6 w-6" />} aria-label={t('Teams')}>
                <div className="space-y-6 pb-20">
                  <div>
                    {mobileTeamsSubTab === 'teams' && (
                    <div className={cardViewMode === 'condensed' ? 'space-y-1.5' : 'space-y-3'}>
                      <TeamList {...teamListProps} emptyText={t('No teams added yet')} />
                    </div>
                    )}
                  </div>

                  {mobileTeamsSubTab === 'supervisors' && (
                    <SupervisorList {...supervisorListProps} emptyText={t('No supervisors added yet')} />
                  )}
                  {mobileTeamsSubTab === 'log' && renderEventLog()}
                </div>
              </Tab>

              {/* EQUIPMENT TAB */}
              <Tab key="equipment" title={<BriefcaseMedical className="h-6 w-6" />} aria-label={t('Equipment')}>
                <div className="space-y-6 pb-20">
                  <div>
                    <div className="space-y-3">
                      {vehiclesOn && mobileEquipmentSubTab === 'vehicles' ? (
                        <VehicleList {...vehicleListProps} emptyText={t('No vehicles configured')} />
                      ) : (
                        <EquipmentList {...equipmentListProps} emptyText={t('No equipment configured')} />
                      )}
                    </div>
                  </div>
                </div>
              </Tab>

              <Tab key="calls" title={<CrowdcadRadioIcon className="h-6 w-6" />} aria-label={t('Calls')}>
                <div className="space-y-6 pb-20">
                  <div>
                    {(() => {
                      const mobileZoneFilter = callZoneFilter.has('all')
                        ? undefined
                        : (call: Call) => getCallZoneIds(call, venueLayers).some(id => callZoneFilter.has(id));
                      const activeMobileCalls = sortActiveCalls(
                        event.calls
                          .filter((call: Call) => !['Delivered', 'Refusal', 'NMM', 'Treat and Release', 'Rolled', 'Resolved', 'Unable to Locate'].includes(call.status))
                          .filter((call: Call) => !mobileZoneFilter || mobileZoneFilter(call)),
                        callSortMode
                      );
                      const resolvedMobileCalls = sortResolvedCalls(
                        event.calls.filter((c: Call) => isCallResolved(c) && (!mobileZoneFilter || mobileZoneFilter(c)))
                      );
                      return (
                        <>
                          <div className="dispatch-shell-list">
                            {isMobile && activeMobileCalls.map(renderMobileCallCard)}
                            {activeMobileCalls.length === 0 && (!showResolvedCalls || resolvedMobileCalls.length === 0) && (
                              <TrackingEmpty icon={CrowdcadRadioIcon} text={callsEmptyText} className="min-h-[55vh]" />
                            )}
                          </div>
                          <DispatchMotionCell isOpen={showResolvedCalls} animate>
                            {/* Manual top border (rather than the shared .dispatch-shell-list
                                adjacent-sibling CSS) since this list is a separate DOM subtree
                                from the active list above, so the sibling-based divider rule
                                can't bridge the seam between the last active and first
                                resolved card. */}
                            <div className={`dispatch-shell-list ${activeMobileCalls.length > 0 ? 'border-t border-surface-liner/60' : ''}`}>
                              {isMobile && resolvedMobileCalls.map(renderMobileCallCard)}
                            </div>
                          </DispatchMotionCell>
                        </>
                      );
                    })()}
                    {event.calls.some((c: Call) => isCallResolved(c)) && (
                    <div className="flex justify-center pt-3">
                      <button
                        onClick={() => setShowResolvedCalls(prev => !prev)}
                        className="text-surface-faint text-base hover:text-surface-light"
                      >
                        {showResolvedCalls ? t('Hide Resolved Calls') : t('Show Resolved Calls')}
                      </button>
                    </div>
                    )}
                  </div>
                </div>
              </Tab>

              {/* CLINIC TAB - single tab, switch clinic via the dropdown when multiple are configured */}
              <Tab key="clinic" title={<HousePlus className="h-6 w-6" />} aria-label={t('Clinic')}>
                <div className="space-y-6 pb-20">
                  <div>
                    {(() => {
                      const activeMobileClinicCalls = sortActiveCalls(
                        (event.calls || [])
                          .filter(c => c.status === 'Delivered' && !isClinicCallResolved(c) && (clinics.length <= 1 || (c.clinicId ?? clinics[0]?.id) === mobileClinicId)),
                        'oldest'
                      );
                      const resolvedMobileClinicCalls = sortResolvedCalls(
                        (event.calls || []).filter(c => isClinicCallResolved(c) && (clinics.length <= 1 || (c.clinicId ?? clinics[0]?.id) === mobileClinicId))
                      );
                      return (
                        <>
                          <div className="dispatch-shell-list">
                            {isMobile && activeMobileClinicCalls.map(renderMobileClinicCard)}
                            {activeMobileClinicCalls.length === 0 && (!showResolvedClinicCalls || resolvedMobileClinicCalls.length === 0) && (
                              <TrackingEmpty icon={HousePlus} text={clinicEmptyText(clinics.find(c => c.id === mobileClinicId)?.name, t)} className="min-h-[55vh]" />
                            )}
                          </div>
                          <DispatchMotionCell isOpen={showResolvedClinicCalls} animate>
                            {/* See the Calls tab's identical comment: manual border since this
                                is a separate DOM subtree from the active list above. */}
                            <div className={`dispatch-shell-list ${activeMobileClinicCalls.length > 0 ? 'border-t border-surface-liner/60' : ''}`}>
                              {isMobile && resolvedMobileClinicCalls.map(renderMobileClinicCard)}
                            </div>
                          </DispatchMotionCell>
                        </>
                      );
                    })()}
                    {(event.calls || []).some(c => isClinicCallResolved(c) && (clinics.length <= 1 || (c.clinicId ?? clinics[0]?.id) === mobileClinicId)) && (
                    <div className="flex justify-center pt-3">
                      <button
                        onClick={() => setShowResolvedClinicCalls(prev => !prev)}
                        className="text-surface-faint text-base hover:text-surface-light"
                      >
                        {showResolvedClinicCalls ? t('Hide Resolved Clinic Calls') : t('Show Resolved Clinic Calls')}
                      </button>
                    </div>
                    )}
                  </div>
                </div>
              </Tab>

              {hasVenueMapImage && (
                <Tab key="map" title={<MapIcon className="h-6 w-6" />} aria-label={t('Map')}>
                  <FillToTabBar tabBarLabel="Dispatch sections" className="pt-3">
                    <VenueMapTab
                      layers={venueLayers}
                      venueName={event?.venue?.name}
                      staff={event.staff || []}
                      supervisor={event.supervisor || []}
                      equipment={mapEquipment}
                      teamTimers={teamTimers}
                      calls={event.calls || []}
                      clinics={clinics}
                      showPosts={hasPostingSchedule(event)}
                      postNames={postNames}
                      onAddCallAtPost={(location) => openAddCallModal({ location })}
                      onAddCallForTeam={(assignedTeam) => openAddCallModal({ assignedTeam })}
                      onAddCall={() => openAddCallModal()}
                      onAddCallAtPoint={(locationPoint, location) => openAddCallModal({ location, locationPoint, locationSuggested: true })}
                      focusTeamRequest={mapTeamFocusRequest}
                      focusSupervisorRequest={mapSupervisorFocusRequest}
                      focusEquipmentRequest={mapEquipmentFocusRequest}
                      onTeamFocusHandled={() => setMapTeamFocusRequest(null)}
                      onSupervisorFocusHandled={() => setMapSupervisorFocusRequest(null)}
                      onEquipmentFocusHandled={() => setMapEquipmentFocusRequest(null)}
                      overlay={takOverlay}
                      onOpenCall={openCallFromMap}
                      onOpenEquipment={openEquipmentFromMap}
                      vehicles={eventVehicles(event)}
                    />
                  </FillToTabBar>
                </Tab>
              )}
            </Tabs>
          </div>
        </div>
      </main>

      <PostingScheduleModal
        isOpen={showPostingSchedule}
        onClose={() => setShowPostingSchedule(false)}
        event={event}
        postAssignments={postAssignments}
        onPostAssignment={handlePostAssignment}
        onBulkPostAssignment={handleBulkPostAssignment}
        onClearAllPostAssignments={handleClearAllPostAssignments}
        onUpdatePostingTime={handleUpdatePostingTime}
        getCurrentActiveTime={getCurrentActiveTime}
        updateEvent={updateEvent}
        notifyPostAssignmentChange={notifyPostAssignmentChange}
      />

      {/* Lite's clear and delete confirms */}
      {liteConfirmDialog}

      {!isLiteMode && (
        <>
          {/* Cloud-only modals */}
          <EventSummaryModal
            open={showEventSummary}
            onClose={() => setShowEventSummary(false)}
            onExportCsv={handleExportSummaryCsv}
            eventId={event.id}
          />

          {/* Idle lock: signed-in dispatch only, never Lite. */}
          <IdleLock enabled={!isLiteMode && !!user} />

          <EndEventModal
            isOpen={showEndEventModal}
            onClose={() => setShowEndEventModal(false)}
            onConfirm={handleEndEvent}
          />
        </>
      )}

      {showDuplicateModal && selectedDuplicateCallId && (
        <DuplicateCallModal
          duplicateCallId={selectedDuplicateCallId}
          calls={event.calls}
          callDisplayNumberMap={callDisplayNumberMap}
          onSelectOriginal={handleResolveDuplicate}
          onClose={() => setShowDuplicateModal(false)}
        />
      )}
    </DispatchExtrasProvider>
    </DispatchVocabularyProvider>
  );
}
