/**
 * Every field of CrowdCAD's own PocketBase collections, in one place. PocketBase silently drops a field that isn't
 * declared, so a field missing here works on Firebase and is lost on PocketBase.
 *
 * Read by scripts/setup-pocketbase.js (every install and the browser tests run it) and by the parity
 * checks (src/lib/backendParity.test.ts), which compare it with src/app/types.ts and docs/ICD.md. Access rules stay
 * in setup-pocketbase.js. Only Node's built-ins here: the setup container has no packages.
 *
 * A number that means something when it's 0 and something else when it's unset has to be a `json` field: PocketBase
 * reads an unset `number` back as 0.
 */

/** Stamped by PocketBase on every save of an event: the version a save is checked against (NOT_STALE). */
const SAVED_AT_FIELD = { name: 'savedAt', type: 'autodate', onCreate: true, onUpdate: true };

const COLLECTIONS = {
  settings: [
    { name: 'key', type: 'text', required: true },
    { name: 'list', type: 'json' },
    // A setting that isn't a list, such as the security settings (src/lib/securitySettings.ts).
    { name: 'value', type: 'json' },
  ],

  venues: [
    { name: 'name', type: 'text', required: true },
    { name: 'userId', type: 'text' },
    { name: 'equipment', type: 'json' },
    { name: 'layers', type: 'json' },
    { name: 'posts', type: 'json' },
    { name: 'mapUrl', type: 'text' },
    { name: 'sharedWith', type: 'json' },
    { name: 'isOrgVenue', type: 'bool' },
    // Offline maps (src/lib/offline/maps.ts).
    { name: 'offlineMaps', type: 'bool' },
    { name: 'setupSteps', type: 'json' },
    // Vehicles (src/lib/vehicles.ts).
    { name: 'vehiclesEnabled', type: 'bool' },
    { name: 'vehicles', type: 'json' },
    { name: 'defaultHospitals', type: 'json' },
    // The venue's details (venue setup's first step), shown on its overview.
    { name: 'description', type: 'text', max: 2000 },
    { name: 'address', type: 'text', max: 300 },
    { name: 'contactInfo', type: 'text', max: 500 },
    { name: 'leads', type: 'json' },
  ],

  events: [
    { name: 'name', type: 'text' },
    { name: 'date', type: 'text' },
    { name: 'userId', type: 'text' },
    { name: 'venue', type: 'json' },
    { name: 'sharedWith', type: 'json' },
    { name: 'postingTimes', type: 'json' },
    { name: 'staff', type: 'json' },
    { name: 'supervisor', type: 'json' },
    { name: 'calls', type: 'json' },
    { name: 'status', type: 'text' },
    { name: 'eventPosts', type: 'json' },
    { name: 'eventEquipment', type: 'json' },
    { name: 'vehiclesEnabled', type: 'bool' },
    { name: 'eventVehicles', type: 'json' },
    { name: 'pendingAssignments', type: 'json' },
    { name: 'postAssignments', type: 'json' },
    { name: 'interactionSessions', type: 'json' },
    { name: 'clinics', type: 'json' },
    { name: 'dispatchZones', type: 'json' },
    { name: 'eventLog', type: 'json' },
    { name: 'isOrgEvent', type: 'bool' },
    { name: 'ended', type: 'bool' },
    { name: 'endedAt', type: 'number' },
    { name: 'mapMode', type: 'text' },
    { name: 'defaultHospitals', type: 'json' },
    { name: 'legalHold', type: 'bool' },
    { name: 'legalHoldAt', type: 'number' },
    { name: 'legalHoldBy', type: 'text' },
    { name: 'attendance', type: 'number' },
    // The event's schedule (event setup's start, end and call times).
    { name: 'scheduleStart', type: 'number' },
    { name: 'scheduleEnd', type: 'number' },
    { name: 'callTime', type: 'text', max: 5 },
    { name: 'createdAt', type: 'text' },
    // Surges. Thresholds are json: an unset number reads back as 0, which would put every older event over it.
    { name: 'surgeLimitPercent', type: 'json' },
    { name: 'pendingTransportSurgeThreshold', type: 'json' },
    { name: 'unassignedCallSurgeSeconds', type: 'json' },
    { name: 'manualSurgeActive', type: 'bool' },
    { name: 'manualSurgeStartedAt', type: 'json' },
    { name: 'surgeLog', type: 'json' },
    SAVED_AT_FIELD,
  ],

  dispatchLogs: [
    { name: 'eventId', type: 'text' },
    { name: 'userId', type: 'text' },
    { name: 'data', type: 'json' },
  ],

  audit: [
    { name: 't', type: 'number', required: true },
    { name: 'uid', type: 'text', required: true },
    { name: 'actor', type: 'text' },
    { name: 'action', type: 'text', required: true, max: 64 },
    { name: 'target', type: 'text', max: 200 },
    { name: 'eventId', type: 'text' },
    { name: 'detail', type: 'text', max: 500 },
  ],

  roster: [
    { name: 'name', type: 'text', required: true, max: 80 },
    { name: 'licensure', type: 'text', max: 40 },
    { name: 'eventsStaffed', type: 'number' },
    { name: 'staffedEventIds', type: 'json' },
    { name: 'region', type: 'text', max: 80 },
    { name: 'email', type: 'text', max: 120 },
    { name: 'phone', type: 'text', max: 40 },
    { name: 'notes', type: 'text', max: 1000 },
    { name: 'role', type: 'text', max: 20 },
    { name: 'updatedAt', type: 'number' },
  ],

  rosterNotes: [{ name: 'notes', type: 'text', max: 1000 }],

  calendar: [
    { name: 'eventId', type: 'text' },
    { name: 'name', type: 'text', max: 200 },
    { name: 'day', type: 'text', max: 10 },
    { name: 'venueId', type: 'text' },
    { name: 'venueName', type: 'text', max: 200 },
    { name: 'status', type: 'text', max: 20 },
    { name: 'scheduleStart', type: 'number' },
    { name: 'scheduleEnd', type: 'number' },
    { name: 'callTime', type: 'text', max: 5 },
    { name: 'updatedAt', type: 'number' },
  ],

  _storage: [
    { name: 'path', type: 'text', required: true },
    { name: 'file', type: 'file', options: { maxSelect: 1, maxSize: 52428800 } },
    // The account that uploaded it, who may replace or delete it.
    { name: 'owner', type: 'text' },
  ],

  dispatchVocabularyPresets: [
    { name: 'name', type: 'text', max: 200 },
    { name: 'terms', type: 'json' },
    { name: 'createdBy', type: 'text' },
    { name: 'createdByName', type: 'text', max: 200 },
    { name: 'basedOn', type: 'text' },
    { name: 'createdAt', type: 'number' },
  ],
};

/** Added to PocketBase's built-in `users` collection. */
const USER_FIELDS = [
  // Member role (src/lib/roles.ts). The rules name it, so it's added before any rule.
  { name: 'role', type: 'text' },
  // Admins (Settings, Profile > Admin): scripts/setAdminPocketbase.js makes the first one.
  { name: 'isAdmin', type: 'bool' },
  // Whether the address is known to be the person's own (EMAIL_TRUSTED in scripts/pocketbase-rules.js).
  { name: 'approvedEmail', type: 'text' },
  // The dispatcher's chosen dispatch language (src/hooks/useDispatchVocabulary.ts).
  { name: 'dispatchVocabularyPresetId', type: 'text' },
];

module.exports = { COLLECTIONS, USER_FIELDS };
