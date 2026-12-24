import type { MapAlignment, MapArea } from '@/lib/geo/types';

/** A venue location: a bare name, or a point on the map. */
export type Post = string | PostPoint;

export interface PostPoint {
    name: string;
    x: number | null; // percentage of width
    y: number | null; // percentage of height
    isClinic?: boolean;
    clinicId?: string; // stable id, set once when isClinic first becomes true
    /** One of the venue's standard posts: selected by default for a new event (src/lib/standardPosts.ts). */
    standard?: boolean;
    // Real coordinates. On a geo layer (aligned image or drawn area, see src/lib/geo/layers.ts) they are the
    // post's position, and x/y are set only when the post is inside the image. On an image layer they are
    // provenance from a GIS import and rendering uses x/y.
    lat?: number | null;
    lng?: number | null;
}

export interface Clinic {
  id: string;
  name: string;
}

/** A polygon area drawn on a venue map layer, e.g. "Zone 2" or "North Field". */
export interface Zone {
  id: string; // stable, generated once when the zone is drawn — never reissued on rename/recolor/edit
  name: string;
  color: string; // hex, e.g. "#3b82f6"
  points: { x: number; y: number }[]; // percent-of-image polygon vertices, in order
  coords?: { lat: number; lng: number }[]; // the same polygon in real coordinates, on a geo layer
  isDispatchZone?: boolean; // when true, gets its own "{name} Calls" tab in the dispatch view
}

export interface DispatchZone {
  id: string; // matches a dispatch-zone-flagged Zone.id
  name: string;
}

export interface GeoBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

export interface Layer {
  id: string;
  name: string;
  mapUrl?: string;
  posts: Post[];
  zones?: Zone[];
  geoBounds?: GeoBounds; // present when this layer's mapUrl was georeferenced via a GIS import
  /** The image's real-world alignment (venue setup's Map alignment step). Makes this a geo layer. */
  alignment?: MapAlignment;
  /** The same, from venues aligned while this was a TAK-only step; still read. */
  takAlignment?: MapAlignment;
  /** A drawn area of interest for a layer with no image; makes this a geo layer centered on it. */
  area?: MapArea;
}

export interface Venue {
  id: string;
  name: string;
  equipment: Equipment[];
  layers?: Layer[];
  posts?: Post[];
  mapUrl?: string;
  userId: string;
  sharedWith?: string[]; // Array of emails
  isOrgVenue?: boolean; // Visible to all users on this instance, set by an admin
  /** Ids of the setup steps looked at by the last save, so editing the venue shows them as done. */
  setupSteps?: string[];
  /** Dispatch computers should keep this venue's street maps for offline use (src/lib/offline/maps.ts). */
  offlineMaps?: boolean;
  /** Vehicles are set up for this venue (src/lib/vehicles.ts). */
  vehiclesEnabled?: boolean;
  vehicles?: Vehicle[];
  /** Hospitals picked in venue setup (optional), with their location when found on the map. */
  defaultHospitals?: DefaultHospital[];
  /** Venue setup's details, shown on the venue's overview (everyone who can see the venue, responders too). */
  description?: string;
  address?: string;
  /** Who to reach about the venue in general, e.g. the front office's phone. */
  contactInfo?: string;
  /** The venue's leads: supervisors picked from the roster, or typed in. */
  leads?: VenueLead[];
}

/** A venue lead, with how to reach them. `rosterId` is set when picked from the roster. */
export interface VenueLead {
  name: string;
  phone?: string;
  email?: string;
  rosterId?: string;
}

/**
 * A cart or other vehicle. Equipment on it has the vehicle's name as its
 * location; the vehicle's own location is a post, or the unit crewing it.
 */
export interface Vehicle {
  id: string;
  name: string;
  location?: string;
}

/** A hospital picked in venue setup, typed or found near a point (with its location then). */
export interface DefaultHospital {
  id: string;
  name: string;
  lat?: number;
  lng?: number;
}

export interface Event {
  id: string;
  name: string;
  date: string;
  venue: Venue;
  sharedWith?: string[]; // Array of emails
  isOrgEvent?: boolean; // Visible to every member of the org, set by an admin
  postingTimes: string[];
  staff: Staff[];
  supervisor: Supervisor[];
  userId: string;
  calls: Call[];
  /** 'scheduled': set up ahead of its day (the calendar) and not launched yet; Launch makes it 'active'. */
  status?: 'draft' | 'active' | 'scheduled';
  createdAt?: string | number;
  pendingAssignments?: {
    [team: string]: { post: string; time: string };
  };
  eventPosts: Post[];
  eventEquipment: EventEquipment[];
  /** Vehicles are on for this event: the dispatch board shows a Vehicles tab. */
  vehiclesEnabled?: boolean;
  eventVehicles?: Vehicle[];
  ended?: boolean;
  /** Epoch ms when the event was ended (manually, or by the 1-hour-no-activity backup) — unset while active. */
  endedAt?: number;
  /** Legal hold (src/lib/records/client.ts): while set, the event can't be deleted or purged by retention. Owner or admin only. */
  legalHold?: boolean;
  /** When the hold was placed (epoch ms), and by whom (email). */
  legalHoldAt?: number;
  legalHoldBy?: string;
  postAssignments?: PostAssignment;
  clinics?: Clinic[];
  dispatchZones?: DispatchZone[];

  postingStart?: string | number;
  postingEnd?: string | number;
  scheduleStart?: string | number;
  scheduleEnd?: string | number;
  /** When staff should arrive, "HH:MM" on the event's day (optional, event setup). */
  callTime?: string;
  startTime?: string | number;
  endTime?: string | number;
  start?: string | number;
  end?: string | number;

  interactionSessions?: InteractionSession[];

  /** Percent of teams actively on calls at which the surge display turns red. Defaults to 70 when unset. */
  surgeLimitPercent?: number;

  /** Combined count of calls + clinic patients marked pending transport at which a surge alert fires. Defaults to 3 when unset. */
  pendingTransportSurgeThreshold?: number;

  /** Seconds an unassigned ("Pending") call may sit without a team before a surge alert fires. Defaults to 120 (2:00) when unset. */
  unassignedCallSurgeSeconds?: number;

  /** Hospitals picked in event setup before they moved to venue setup (`Venue.defaultHospitals`); still read when set. */
  defaultHospitals?: DefaultHospital[];

  /** Map mode: unset or 'standard' for a standard event; 'tak' loads the optional TAK live-tracking module. Core reads it only to decide whether to load that module. Owner/admin only. */
  mapMode?: 'standard' | 'tak';

  /** Manually declared "surge" state for the ops team, toggled via the Surge button beside the Calls/Clinic tabs — distinct from the automatic `surgeLimitPercent` threshold indicator. */
  manualSurgeActive?: boolean;
  /** Epoch ms when the current manual surge was started; cleared when surge is turned off. */
  manualSurgeStartedAt?: number;
  /** Every surge period this event has had, oldest first. The last entry's `endedAt` is unset while a surge is currently active (mirrors `manualSurgeActive`/`manualSurgeStartedAt`). */
  surgeLog?: SurgePeriod[];

  /** How many people attended, entered on the summary page; reports show calls per 1,000 attendees from it. */
  attendance?: number;

  /** Notes typed into the dispatch board's Log view while it had a note box (it searches now); still shown there. "HHMM - text". */
  eventLog?: TeamLogEntry[];
}

export interface SurgePeriod {
  startedAt: number;
  /** Unset while this surge is still active. */
  endedAt?: number;
}

export interface TeamLogEntry {
  timestamp: number;
  message: string;
}

export interface Staff {
  /** Stable id, generated at creation and kept across renames (src/lib/teamId.ts). Read only by the optional TAK module; older teams may lack it. */
  id?: string;
  team: string;
  location: string;
  status: string;
  members: string[];
  log?: TeamLogEntry[];
  originalPost?: string;
  /** Epoch ms when the unit entered its current status/location — drives its timer. Stamped by the dispatch page on every status or location change. */
  statusSince?: number;
}

export interface Supervisor {
  /** Stable id, generated at creation and kept across renames (src/lib/teamId.ts). Read by extension packs (e.g. live tracking); older entries may lack it. */
  id?: string;
  team: string;
  location: string;
  status: string;
  member: string;
  log?: TeamLogEntry[];
  originalPost?: string;
  /** Epoch ms when the unit entered its current status/location — drives its timer. Stamped by the dispatch page on every status or location change. */
  statusSince?: number;
}

export type PostAssignment = {
  [time: string]: {
    [post: string]: string;
  };
};

export interface CallLogEntry {
  timestamp: number;
  message: string;
}

export interface DetachedTeam {
  team: string;
  reason: string;
  /** What kind of assignment this was, so a revert knows how to restore it. Defaults to 'team' when absent (legacy data). */
  kind?: 'team' | 'supervisor' | 'equipment';
  /** Status the team/supervisor held immediately before this detachment, used to revert. */
  previousStatus?: string;
  /** Location the team/supervisor held immediately before this detachment, used to revert. */
  previousLocation?: string;
  /** Names of equipment items that moved off this team at detach time (kind === 'equipment' only), used to revert. */
  equipmentNames?: string[];
}

export type ClinicOutcome = "Discharged" | "AMA" | "Rolled from Clinic" | "Transported" | "Pending Transport";

export interface Call {
  id: string;
  order: number;
  status: string;
  location: string;
  assignedTeam: string[];
  chiefComplaint: string;
  source?: string;
  age?: string;
  gender?: string;
  priority?: boolean;
  /** Pins this call to the top of its list (below Priority calls). Never logged, and cleared automatically once the call resolves. */
  pin?: boolean;
  /** A point dropped on the map for a place that isn't a venue location; `location` still names it in words. */
  locationPoint?: { lat: number; lng: number };
  duplicate?: boolean;
  duplicateOf?: string;
  log?: CallLogEntry[];
  notes?: string;
  detachedTeams?: DetachedTeam[];
  equipmentTeams?: string[];
  equipment?: string[];
  clinic?: boolean;
  clinicId?: string;
  outcome?: ClinicOutcome;
  /** Ambulance/transport unit number captured when outcome is set to 'Transported'. */
  transportUnit?: string;
  /** A reporting category set in the summary's review (src/lib/complaintCategories.ts); unset, it's worked out from the complaint. */
  complaintCategory?: string;
}

export interface CallLogEntry {
  timestamp: number;
  message: string;
}

export type EquipmentStatus = string;

/**
 * Where a piece of equipment is in its run (src/lib/equipmentCustody.ts):
 * waiting at a post, being fetched, carried by a team, left with the care
 * team on scene, on its way back, or in a clinic.
 */
export type EquipmentPhase = 'staged' | 'retrieving' | 'carried' | 'with_care_team' | 'returning' | 'in_clinic';

/** Who or what has the equipment right now. Its map position follows this. */
export interface EquipmentHolder {
  kind: 'post' | 'team' | 'clinic';
  /** Post or location name, unit name (Staff.team / Supervisor.team), or clinic name. */
  name: string;
}

export interface EquipmentCustodyEntry {
  /** Epoch ms. */
  t: number;
  phase: EquipmentPhase;
  holder: EquipmentHolder;
  /** The unit sent to fetch it, while `phase` is 'retrieving'. */
  team?: string;
  /** What caused the change: a unit's status, a dispatcher's manual edit, or a live-tracking suggestion they confirmed. */
  by: 'status' | 'dispatcher' | 'tracking';
}

export interface Equipment {
  id: string;
  name: string;
  status: EquipmentStatus;
  assignedTeam?: string | null;
  location?: string;
  /** Absent on equipment from before custody tracking; custodyOf() derives it from status, assignedTeam and location. */
  phase?: EquipmentPhase;
  holder?: EquipmentHolder;
  /** Most recent custody changes, oldest first (capped). */
  custodyLog?: EquipmentCustodyEntry[];
}

export type EventEquipment = Equipment & { locationId?: string; defaultLocation?: string; notes?: string };

export interface Area {
  id: string;
  shape: "circle" | "rect" | "poly";
  coords: number[];
  preFillColor: string;
  fillColor: string;
  strokeColor: string;
  lineWidth: number;
  active: boolean;
  disabled: boolean;
}

export interface ImgMap {
  name: string;
  areas: Area[];
}

export interface MouseClickLog {
  timestamp: number;
}

export interface KeyStrokeLog {
  timestamp: number;
}

export interface InteractionSession {
  sessionId: string;
  eventId: string;
  startTime: number;
  endTime?: number;
  mouseClicks: MouseClickLog[];
  keyStrokes: KeyStrokeLog[];
}

export type EquipmentItem = {
  name: string;
  stagingLocation: string; // Default/designated staging location
  currentLocation?: string; // Current location override
  status: string; // 'Available' or 'Call X'
  callId?: string; // Associated call ID if on a call
  deliveryTeam?: string; // Team delivering the equipment
  needsRefresh?: boolean; // Whether equipment needs to be marked ready after clinic delivery
  notes?: string; // Additional details/notes about the equipment
  phase?: EquipmentPhase;
  holder?: EquipmentHolder;
  /** Unit sent to fetch it (phase 'retrieving') or holding it. */
  assignedTeam?: string | null;
};

export type Role = {
  name: string;
  fullName: string;
}