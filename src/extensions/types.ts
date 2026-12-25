/**
 * The extension contract: how optional feature packs
 * plug into the shared app without shared code naming them.
 *
 * A pack is a CrowdcadExtension. Every member is optional; shared code asks
 * all installed packs (src/extensions/installed.ts) through the helpers in
 * src/extensions/index.ts and works the same with none installed, which is
 * the public build.
 *
 * Keep members generic (a unit card, a right-panel tab, a log row), never
 * shaped after one feature, so a new pack (messaging, scanning, a TAK plugin,
 * an API integration) plugs into the same points. Cross-cutting reactions
 * (send a receipt when counts arrive, push to an integration) subscribe to
 * AppEvents instead of adding a member.
 */
import type { ComponentType, ReactNode } from 'react';
import type { Call, Event, Layer, PostPoint, Staff, TeamLogEntry, Venue } from '@/app/types';
import type { TransactionContext as Tx } from '@/lib/services/types';
import type { MapOverlay } from '@/components/modals/event/venuemapmodal';
import type { HeatPoint } from '@/components/geo/BasemapView';
import type { TrainingModule, TrainingStep, TrainingTrack } from '@/training/types';
import type { UnitTracking } from '@/lib/unitTracking';

/* ------------------------------------------------------------------ events */

/** Things that happen in the shared app. Packs react with `on`. */
export interface AppEvents {
  'event.created': { eventId: string; event: Event };
  'event.ended': { eventId: string; event: Event };
  'unit.statusChanged': { eventId: string; event: Event; unit: string; from: string; to: string };
}
export type AppEventName = keyof AppEvents;
export type AppEventHandlers = { [K in AppEventName]?: (payload: AppEvents[K]) => void | Promise<void> };

/* ---------------------------------------------------------------- data */

/**
 * Data a pack keeps in its own documents beside the event (cloud events on
 * Firebase only; Lite and PocketBase keep everything on the event). Merged
 * into the Event the board sees, and split back out on every write.
 */
export interface EventDataStore<S = unknown> {
  /** Read inside the board's write transaction. */
  readTx(tx: Tx, eventId: string): Promise<S>;
  /** The event with this pack's state merged in. */
  merge(event: Event, state: S): Event;
  /**
   * Plans this pack's part of a write. `patch` was computed against `current` (state merged in). Do every
   * read here; `write` then only writes (Firestore wants all of a transaction's reads before its writes, and
   * every pack plans before any pack writes). Returns the rest of the patch, for the event document.
   */
  planTx(tx: Tx, eventId: string, current: Event, patch: Partial<Event>, state: S): Promise<{ rest: Partial<Event>; write: () => void }>;
  /** One read, outside a transaction (e.g. the summary page). */
  load(eventId: string): Promise<S>;
  /** Sees each event document exactly as the server sent it, before any merge (e.g. to spot data still kept inline). */
  onServerEvent?(eventId: string, event: Event): void;
  /** Live updates: calls `onChange` with a function that merges the latest state into an event. */
  subscribe(eventId: string, onChange: (merge: (event: Event) => Event) => void): () => void;
}

/* ------------------------------------------------------------ dispatch */

/** What the dispatch page gives packs. */
/** A labeled value in a unit card's dropdown. */
export interface UnitField {
  label: string;
  value: ReactNode;
  testId?: string;
}

export interface DispatchHost {
  /** Sets a unit's status as if picked on its card (`detail` as the card would pass it). */
  setUnitStatus: (unit: string, status: string, detail?: string) => Promise<void>;
  eventId: string;
  event: Event;
  uid?: string;
  isLite: boolean;
  isMobile: boolean;
  isOwner: boolean;
  venueLayers: Layer[];
  t: (key: string) => string;
  /**
   * The board's write path (transactional; the functional form reads the latest event). `undoable: false` can't be
   * undone with Ctrl+Z, nor can anything before it; `background` is a write the dispatcher didn't make, which leaves
   * their own last change undoable.
   */
  updateEvent: (update: Partial<Event> | ((current: Event) => Partial<Event>), options?: { bypassEndedCheck?: boolean; undoable?: boolean; background?: boolean }) => Promise<void>;
  /** Replaces the local copy at once (optimistic updates). */
  setLocalEvent: (update: (prev: Event | undefined) => Event | undefined) => void;
  /** Opens a right-panel tab by id (a pack's own or a built-in one). */
  showTab: (id: string) => void;
  /** Live unit positions, when a pack provides them. */
  unitTracking: UnitTracking | null;
  setUnitTracking: (tracking: UnitTracking | null) => void;
  /** Units whose Location comes from live tracking right now. */
  trackedUnits: () => Set<string>;
}

export interface PanelTab {
  id: string;
  label: string;
  /** Shown in place of the label, which then names the tab for its tooltip and screen readers. */
  icon?: ReactNode;
  testId?: string;
  /** On hover, in place of the label (e.g. the label plus a few counts). */
  tooltip?: ReactNode;
  /** Over the top-right corner of the label or icon, e.g. an unread dot (position it absolutely). */
  badge?: ReactNode;
  /** Opened once by itself, e.g. when its feature becomes active. */
  autoOpen?: boolean;
  /** 'end': after the built-in tabs (Calls, clinics, Map) instead of before them; 'far': at the row's right end. */
  placement?: 'start' | 'end' | 'far';
  /** Desktop right panel only (phones use their own layout). */
  render: () => ReactNode;
}

/** Choosing a status may need a detail first (e.g. which clinic, which zone): picked from a short list. */
export interface StatusDetail {
  /** On the picker button ("Select clinic", "Zone"). */
  label: string;
  /** For screen readers ("Select destination clinic"). */
  ariaLabel: string;
  /** Shown when there are no options. */
  emptyContent?: string;
  options: { key: string; label: string }[];
}

/** A row in the event Log view. */
export interface LogRow {
  key: string;
  t: number;
  source: string;
  kind: string;
  text: string;
  /** When set, the row offers Undo. */
  undo?: () => void;
  /** Shown struck through (an entry that was undone). */
  undone?: boolean;
}

/** What a pack adds to one render of the dispatch page (from its `useDispatch` hook). */
export interface DispatchContribution {
  /** Right-panel tabs, after the built-in ones. */
  tabs?: PanelTab[];
  /** Replaces the availability strip while non-null. */
  strip?: ReactNode;
  /** Buttons in the right panel's tab bar. */
  toolbar?: ReactNode;
  /** Modals and other always-mounted UI. */
  mounted?: ReactNode;
  /** A compact item in the app navbar while the page is open, before its end buttons (one line; icon only on phones). */
  navbar?: ReactNode;
  /** Map additions (underlay, toolbar, side panel). */
  mapOverlay?: MapOverlay;
  /** Work that runs while the page is open, rendering nothing (e.g. a tracking agent). */
  background?: ReactNode;
  /** Rows for the Log view. */
  logRows?: LogRow[];
  /**
   * Rows for the Log view that are only loaded while it is open (many, and kept outside the event): mounted by the view,
   * draws nothing, and reports every row it has each time they change.
   */
  LogFeed?: ComponentType<{ event: Event; onRows: (rows: LogRow[]) => void }>;
  /** Read-only lines under a unit's activity log that the pack keeps outside the event; mounted while the card is open. */
  UnitLog?: ComponentType<{ unit: Staff; compact?: boolean }>;
  /** Status options for a unit, replacing the default free statuses. */
  statusOptions?: (unit: Staff) => string[] | null;
  /** A detail to pick with a status (null: none needed). */
  statusDetail?: (status: string) => StatusDetail | null;
  /** Fields and a log line written with a status change; `detail` is the picked option key. */
  statusPatch?: (event: Event, unit: Staff, status: string, detail?: string) => { patch: Partial<Staff>; logMessage?: string } | null;
  /** Fields and a log line written when a unit's Location is changed by hand (e.g. a pack's own place picked as Location). */
  locationPatch?: (event: Event, unit: Staff, location: string) => { patch: Partial<Staff>; logMessage?: string } | null;
  /** A chip on a unit's card. */
  UnitChip?: ComponentType<{ unit: Staff; event: Event; compact?: boolean }>;
  /** Fields in a unit card's dropdown, under its members, labeled like Team (e.g. where it works during an MCI). */
  unitFields?: (unit: Staff) => UnitField[];
  /** A small button in a unit card's top-right corner (e.g. message the unit). Renders nothing when there is none. */
  UnitAction?: ComponentType<{ unit: Staff; event: Event }>;
  /** A chip on a call's card, beside its indicators. */
  CallChip?: ComponentType<{ call: Call }>;
  /** A line under a call's row (desktop) and in its card (mobile), e.g. a change waiting for dispatch. Renders nothing when there is none. */
  CallRowFooter?: ComponentType<{ call: Call }>;
  /** A small mark beside a call's number, e.g. where its details came from. Renders nothing when there is none. */
  CallNumberMark?: ComponentType<{ call: Call }>;
  /** Items at the top of a call's + menu (shadcn DropdownMenu items), e.g. something asked for on the call. Renders nothing when there is none. */
  CallAddMenuItems?: ComponentType<{ call: Call }>;
  /** True when the call's + menu holds something for dispatch: the + button flashes until it doesn't. */
  callAddAttention?: (call: Call) => boolean;
  /** Extra location names to suggest. */
  locations?: string[];
}

/* ------------------------------------------------------------- summary */

/** A step chart over time (each point holds until the next), drawn like the built-in summary charts. */
export interface StepChartSpec {
  id: string;
  title: string;
  data: ({ t: number } & Record<string, number>)[];
  lines: { key: string; name: string; color: string }[];
}

/** A line drawn over the summary's calls chart, on its own scale (e.g. the temperature through the event). */
export interface SummaryLine {
  label: string;
  /** After each value on the scale ("°F"). */
  unit: string;
  points: { t: number; v: number }[];
}

/** What the summary page hands a pack's overview. */
export interface SummaryOverviewHost {
  /** The schedule window the page's charts use. */
  window: { start: number; end: number };
  /** The attendance box (typed after the event), to sit among the overview's numbers. */
  attendanceCell: ReactNode;
  /** A line over the calls chart from any pack (e.g. the temperature). */
  callsLine?: SummaryLine;
}

export interface SummaryContribution {
  /** The overview at the top (headline numbers and figures), in place of the built-in totals; the first pack's is shown. */
  overview?: (host: SummaryOverviewHost) => ReactNode;
  /** Saves the overview's figures as one picture: Export > Figures. */
  exportFigures?: (root: HTMLElement, heading: string, filename: string) => Promise<void>;
  /** Sections after the built-in ones (lay them out with `sectionClassName`). */
  sections?: ReactNode;
  /** Charts after the built-in charts. */
  charts?: StepChartSpec[];
  /** Extra CSV export lines, already formatted (see the summary page's export). */
  csvLines?: string[];
  /** A line over the calls chart; the first pack to give one is drawn. */
  callsLine?: SummaryLine;
  /** Layers for the summary's event map, each with a checkbox. */
  mapLayers?: SummaryMapLayer[];
}

/** A layer a pack adds to the summary's event map (e.g. TAK's heat map). */
export interface SummaryMapLayer {
  id: string;
  label: string;
  /** Drawn on a geo layer's map. */
  heat?: HeatPoint[];
  /** Drawn on an image layer's map (its `markers`). */
  overlay?: MapOverlay;
  /** Shown under the map while the layer is (e.g. a color scale). */
  legend?: ReactNode;
  /** The layer with only one unit's activity (the map's team filter), or null when it has none. Without it, the layer stays as is. */
  forTeam?: (team: string) => SummaryMapLayer | null;
}

/* ---------------------------------------------------------------- pack */

/** The groups of the Settings page, in order (src/app/settings/page.tsx). */
export type SettingsGroup = 'general' | 'roles' | 'people' | 'dispatch' | 'venues' | 'security' | 'email' | 'records' | 'integrations';

export interface CrowdcadExtension {
  id: string;
  /** Event fields the pack owns (copied as they are wherever the app stores a copy of the event, e.g. Lite drafts). */
  eventFields?: string[];
  /** How a venue location's map pin looks, when the pack marks it (e.g. a treatment location): undefined leaves it as is. */
  postMarker?: (post: PostPoint) => 'medical' | undefined;
  /** Pages of the pack that draw their own top bar, so the app's navbar stays off them. */
  ownsTopBar?: (pathname: string) => boolean;
  /** Kinds the pack's Log rows use, offered in the Log filter. */
  logKinds?: { key: string; label: string }[];
  on?: AppEventHandlers;
  /** Own documents beside the event (cloud events on Firebase). */
  eventData?: EventDataStore;
  /**
   * The pack's part of an event's full record (the owner's JSON export, src/lib/records/eventRecord.ts):
   * documents it keeps for the event that `eventData` doesn't already merge into it (logs, receipts,
   * history), as plain data. Null when it has nothing for this event. Never secrets (password or PIN hashes).
   */
  eventRecord?: (eventId: string, event: Event) => Promise<Record<string, unknown> | null>;
  /** Log lines the pack keeps for units outside the event, by unit name, for the summary's logs and CSV. */
  unitLogs?: (eventId: string, event: Event) => Promise<Record<string, TeamLogEntry[]>>;
  /** Lets a pack keep its local copy of an incoming snapshot while its own writes are still saving (stops echoes stepping back). */
  freshen?: (prev: Event | undefined, incoming: Event) => Event;
  /**
   * True for an event that isn't a real one (e.g. made for practice): it is tagged "Practice" wherever it is listed
   * and left out of the calendar, the roster's counts and statistics.
   */
  isPractice?: (event: Event) => boolean;
  /** Actions on a venue's page beside "Start now", for someone who may start events there. */
  venueActions?: { id: string; label: string; href: (venueId: string) => string }[];
  /** Automatic alerts (e.g. surge) stay off while this returns true. */
  alertsMuted?: (event: Event) => boolean;
  /** Ending an event: the pack's part of the same write (e.g. closing something still open on it). */
  endPatch?: (event: Event, now: number) => Partial<Event>;
  /** Called on every render of the dispatch page; may use hooks (packs are fixed per build, so order is stable). */
  useDispatch?: (host: DispatchHost) => DispatchContribution;
  /** Called on every render of the summary page. `sectionClassName` lays a section out like the built-in ones. */
  useSummary?: (eventId: string, event: Event | null, ui: { sectionClassName: string; formatTimestamp: (t: number) => string }) => SummaryContribution;
  /** Event creation: extra settings on the basics step, and what to save once the event exists. */
  /**
   * Venue setup: settings shown on its first step, and whole steps of the pack's own (shown before Review). Both
   * are saved with the venue; a step's own fields are listed in `fields` so they load and save with it.
   */
  venueCreate?: {
    Settings?: ComponentType<VenueSettingsProps>;
    steps?: VenueSetupStep[];
  };
  eventCreate?: {
    Settings?: ComponentType<{
      /** null while the event doesn't exist yet. */
      eventId: string | null;
      uid: string;
      event: Partial<Event>;
      setEvent: (update: (prev: Partial<Event>) => Partial<Event>) => void;
      layers: Layer[];
      /** Settings to hand to afterCreate once the event exists. */
      onPendingChange: (pending: unknown) => void;
    }>;
    afterCreate?: (eventId: string, event: Partial<Event>, pending: unknown) => Promise<void>;
    /** Called as the builder opens the event's dispatch page (in the same tab), whether it was new or a saved draft. */
    onOpen?: (eventId: string, pending: unknown) => void;
  };
  auth?: {
    /** A hint under the sign-in box's email field (e.g. that another kind of username works too). */
    signInHint?: string;
    /** The account email for what was typed in the sign-in box (e.g. a field login's username), or null to use it as typed. */
    signInEmail?: (typed: string) => string | null;
    /** Signs in an account this extension keeps apart from normal ones (e.g. a field login on PocketBase), or null to sign in as usual. */
    signIn?: (email: string, password: string) => Promise<void> | null;
    /** For an account confined to its own pages (e.g. a field login): where it lands and which paths it may stay on. */
    confinedTo?: (email: string | null | undefined) => { home: string; allows: (pathname: string) => boolean } | null;
    /** Another way to sign in, under the signed-out home page's Sign in button (e.g. scanning a code). */
    SignInAlternative?: ComponentType;
  };
  /** Rendered once on every page, from the root layout (e.g. the page's details for a phone's Home Screen). Renders nothing visible. */
  Global?: ComponentType;
  /** Sections in Settings, each under one of its groups (src/app/settings). */
  settingsSections?: { group: SettingsGroup; Section: ComponentType<{ uid: string }> }[];
  /** Older form of settingsSections: these land under Settings > Integrations. */
  adminSections?: ComponentType<{ uid: string }>[];
  training?: {
    tracks?: TrainingTrack[];
    modules?: TrainingModule[];
    /** A module whose `surface` is set shows this instead of the dispatch page. */
    PracticeSurface?: ComponentType<{ module: TrainingModule; store: unknown; eventId: string }>;
    /** Wraps the training player (e.g. a practice login backend). */
    Provider?: ComponentType<{ children: ReactNode }>;
    /** The map panel for a module whose tracking script asks for one (`tracking.panel`), on practice data. */
    TrackingPanel?: ComponentType<{ event: Event; layers: Layer[]; tracking: UnitTracking | null }>;
    /** Steps that point into the TrackingPanel (checked by the module tests like any module's steps). */
    panelSteps?: TrainingStep[];
  };
}

/** What a pack's venue setup settings or step get: the venue being set up, a way to change it, and its map layers. */
export interface VenueSettingsProps {
  venue: Partial<Venue> & Record<string, unknown>;
  setVenue: (update: (prev: Partial<Venue> & Record<string, unknown>) => Record<string, unknown>) => void;
  layers: Layer[];
}

/** A step a pack adds to venue setup, before Review. */
export interface VenueSetupStep {
  id: string;
  label: string;
  Step: ComponentType<VenueSettingsProps>;
  /** Venue fields this step owns (besides the venue's own, such as defaultHospitals): loaded and saved with the venue. */
  fields?: string[];
  /** Its column on the Review step. */
  review?: (venue: Partial<Venue> & Record<string, unknown>) => { label: string; value: string }[];
}
