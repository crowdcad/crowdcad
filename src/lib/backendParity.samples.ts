/**
 * One full record of each shared type, every field set, for the checks that Firebase and PocketBase keep the same
 * things (backendParity.test.ts, backendParity.integration.test.ts). Tests only.
 *
 * `Required<...>` makes type-check fail when a field is added to a type and not here. Give it a value, then the tests
 * say what else it needs: scripts/pocketbase-schema.js and docs/ICD.md.
 */
import type { Event, Venue } from '@/app/types';
import type { CalendarEntry } from './calendar';
import type { DispatchVocabularyPreset } from './dispatchVocabulary/types';
import type { RosterPerson } from './roster';
import type { AuditEntry } from './services/audit';

/** Declared on Event and never saved with it. */
type NotStored =
  // Read from events made before `scheduleStart` and `scheduleEnd`, which only Firebase installs have. Nothing writes them.
  | 'postingStart' | 'postingEnd' | 'startTime' | 'endTime' | 'start' | 'end'
  ;

const HOSPITAL = { id: 'h1', name: 'General', lat: 37.87, lng: -122.27 };

export const venueSample: Required<Venue> = {
  id: 'parityvenue0001',
  name: 'Stadium',
  equipment: [{ id: 'q1', name: 'AED 1', status: 'Available', location: 'Gate A' }],
  layers: [{ id: 'l1', name: 'Main', posts: [{ name: 'Gate A', x: 12.5, y: 40 }], zones: [] }],
  posts: ['Gate A', { name: 'Clinic', x: 1, y: 2, isClinic: true, clinicId: 'c1' }],
  mapUrl: 'https://example.org/map.png',
  userId: 'owner-parity',
  sharedWith: ['helper@example.org'],
  isOrgVenue: true,
  setupSteps: ['basics'],
  offlineMaps: true,
  vehiclesEnabled: true,
  vehicles: [{ id: 'v1', name: 'Cart 1', location: 'Gate A' }],
  defaultHospitals: [HOSPITAL],
  description: 'North side',
  address: '1 Stadium Way',
  contactInfo: 'Front office 555-0100',
  leads: [{ name: 'Jane Doe', phone: '555-0101' }],
};

export const eventSample: Omit<Required<Event>, NotStored> = {
  id: 'parityevent0001',
  name: 'Game',
  date: '2026-12-01T00:00:00.000Z',
  venue: venueSample,
  sharedWith: ['helper@example.org'],
  isOrgEvent: true,
  postingTimes: ['08:00'],
  staff: [{ id: 's1', team: 'Team 1', location: 'Gate A', status: 'Available', members: ['Jane Doe'], statusSince: 1 }],
  supervisor: [{ id: 's2', team: 'Supervisor 1', location: 'Gate A', status: 'Available', member: 'Sam Lee' }],
  userId: 'owner-parity',
  calls: [{ id: 'k1', order: 1, status: 'Active', location: 'Gate A', assignedTeam: ['Team 1'], chiefComplaint: 'Fall' }],
  status: 'active',
  createdAt: '2026-11-01T00:00:00.000Z',
  pendingAssignments: { 'Team 1': { post: 'Gate A', time: '08:00' } },
  eventPosts: ['Gate A'],
  eventEquipment: [{ id: 'q1', name: 'AED 1', status: 'Available', locationId: 'Gate A' }],
  vehiclesEnabled: true,
  eventVehicles: [{ id: 'v1', name: 'Cart 1' }],
  ended: true,
  endedAt: 1_766_000_000_000,
  legalHold: true,
  legalHoldAt: 1_766_000_000_001,
  legalHoldBy: 'admin@example.org',
  postAssignments: { '08:00': { 'Gate A': 'Team 1' } },
  clinics: [{ id: 'c1', name: 'Clinic' }],
  dispatchZones: [{ id: 'z1', name: 'Zone 2' }],
  scheduleStart: 1_765_990_000_000,
  scheduleEnd: 1_766_010_000_000,
  callTime: '07:30',
  interactionSessions: [{ sessionId: 'i1', eventId: 'e1', startTime: 1, mouseClicks: [], keyStrokes: [] }],
  surgeLimitPercent: 65,
  pendingTransportSurgeThreshold: 4,
  unassignedCallSurgeSeconds: 90,
  defaultHospitals: [HOSPITAL],
  mapMode: 'standard',
  manualSurgeActive: true,
  manualSurgeStartedAt: 1_766_000_000_002,
  surgeLog: [{ startedAt: 1, endedAt: 2 }],
  eventLog: [{ timestamp: 1, message: '1405 - Gate B closed' }],
  attendance: 42_000,
};

export const rosterSample: Required<RosterPerson> = {
  id: 'parityperson001', name: 'Jane Doe', licensure: 'EMT', eventsStaffed: 4, staffedEventIds: ['e1'], region: 'Berkeley',
  email: 'jane@example.org', phone: '555-0100', notes: 'Bilingual', role: 'dispatcher', updatedAt: 1_766_000_000_000,
};

export const calendarSample: Required<CalendarEntry> = {
  id: 'parityentry0001', eventId: 'e1', name: 'Game', day: '2026-12-01', venueId: 'v1', venueName: 'Stadium', status: 'scheduled',
  scheduleStart: 1_765_990_000_000, scheduleEnd: 1_766_010_000_000, callTime: '07:30', updatedAt: 1_766_000_000_000,
};

export const presetSample: Required<DispatchVocabularyPreset> = {
  id: 'paritypreset001', name: 'Ours', terms: { Call: 'Job' }, createdBy: 'owner-parity', createdByName: 'Jane Doe', basedOn: 'ems', createdAt: 1_766_000_000_000,
};

export const auditSample: Required<AuditEntry> = {
  t: 1_766_000_000_000, uid: 'owner-parity', actor: 'jane@example.org', action: 'event.end', target: 'Game', eventId: 'e1', detail: 'x',
};

/** By collection. */
export const SAMPLES: Record<string, object> = {
  venues: {
    ...venueSample,
  },
  events: eventSample, roster: rosterSample, calendar: calendarSample, dispatchVocabularyPresets: presetSample, audit: auditSample,
};
