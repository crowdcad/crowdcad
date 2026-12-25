/**
 * Who may do what, once, for both backends: tests/rules/shared.mjs checks these against firestore.rules and
 * tests/rules/pocketbase/shared.mjs against the rules scripts/setup-pocketbase.js applies. A new collection or a
 * changed rule gets its cases here, so one backend can't end up more open than the other. What only one backend has
 * (organizations, batch requests) stays in that backend's own access.mjs.
 *
 * Every case runs on a fresh copy of its record. The runners replace `$owner`, `$self` and so on with account ids and
 * `$now` with the time.
 */

/** Accounts: `role` '' is one from before member roles, which counts as a dispatcher; `verified` is a confirmed address. */
export const ACCOUNTS = {
  owner: {},
  shared: {},
  stranger: {},
  admin: { isAdmin: true },
  supervisor: { role: 'supervisor' },
  responder: { role: 'responder' },
  // Its address is the end of shared@parity.test: a list has to match whole addresses.
  red: {},
  // On the list, with an address nobody has confirmed: anyone can sign up with any address.
  unconfirmed: { verified: false },
};

const event = { userId: '$owner', name: 'Game', sharedWith: ['shared@parity.test', 'unconfirmed@parity.test'], ended: false, calls: [] };

export const RECORDS = {
  event: ['events', event],
  orgEvent: ['events', { ...event, sharedWith: [], isOrgEvent: true }],
  heldEvent: ['events', { ...event, legalHold: true }],
  venue: ['venues', { userId: '$owner', name: 'Stadium', sharedWith: ['shared@parity.test', 'unconfirmed@parity.test'] }],
  orgVenue: ['venues', { userId: '$owner', name: 'Shared', isOrgVenue: true }],
  dispatchLog: ['dispatchLogs', { userId: '$owner', eventId: 'e1' }],
  auditRow: ['audit', { t: '$now', uid: '$owner', actor: 'owner@parity.test', action: 'auth.sign_in' }],
  setting: ['settings', { key: 'certifications', list: ['CPR'] }],
  person: ['roster', { name: 'Jane Doe', licensure: 'EMT', phone: '555-0100' }],
  responderPerson: ['roster', { name: 'Res Ponder', email: 'responder@parity.test' }],
  rosterNote: ['rosterNotes', { notes: 'Admins only' }],
  calendarEntry: ['calendar', { eventId: 'e1', name: 'Game', day: '2026-12-01', status: 'scheduled' }],
  preset: ['dispatchVocabularyPresets', { createdBy: '$owner', name: 'Mine' }],
};

const everyone = ['owner', 'shared', 'stranger', 'admin', 'supervisor', 'responder', 'signedOut'];

/** `may` are the accounts allowed; everyone else must be refused. `data` is what an update changes. */
const only = (record, op, may, data) => everyone.map((who) => ({ who, op, record, data, allowed: may.includes(who) }));

const signedIn = everyone.filter((who) => who !== 'signedOut');

export const CASES = [
  ...only('event', 'read', ['owner', 'shared', 'admin']),
  ...only('event', 'update', ['owner', 'shared', 'admin'], { calls: [] }),
  ...only('event', 'delete', ['owner', 'admin']),
  // Creating names yourself as the owner, and a responder's role may not start events.
  ...only('event', 'create', ['owner', 'shared', 'stranger', 'admin', 'supervisor'], { userId: '$self' }),
  ...['shared', 'stranger', 'admin'].map((who) => ({ who, op: 'create', record: 'event', data: { userId: '$owner' }, allowed: false })),
  // Someone it's shared with dispatches it, but doesn't decide who owns, sees, ends or holds it.
  ...Object.entries({
    userId: '$self', sharedWith: ['me@parity.test'], isOrgEvent: true, ended: true, endedAt: 1, mapMode: 'live',
    legalHold: true, legalHoldAt: 1, legalHoldBy: 'x',
  }).map(([field, value]) => ({ who: 'shared', op: 'update', record: 'event', data: { [field]: value }, allowed: false })),
  ...['red', 'unconfirmed'].flatMap((who) => [
    { who, op: 'read', record: 'event', allowed: false },
    { who, op: 'update', record: 'event', data: { calls: [] }, allowed: false },
    { who, op: 'read', record: 'venue', allowed: false },
  ]),
  { who: 'owner', op: 'update', record: 'event', data: { ended: true, endedAt: 1 }, allowed: true },

  ...only('orgEvent', 'read', ['owner', 'shared', 'stranger', 'admin', 'supervisor']),
  ...only('orgEvent', 'update', ['owner', 'shared', 'stranger', 'admin', 'supervisor'], { calls: [] }),
  ...only('orgEvent', 'delete', ['owner', 'admin']),
  // Nobody deletes an event on legal hold.
  ...only('heldEvent', 'delete', []),

  ...only('venue', 'read', ['owner', 'shared', 'admin']),
  ...only('venue', 'update', ['owner', 'admin'], { name: 'x' }),
  ...only('venue', 'delete', ['owner', 'admin']),
  ...only('venue', 'create', signedIn, { userId: '$self' }),
  { who: 'stranger', op: 'create', record: 'venue', data: { userId: '$owner' }, allowed: false },
  ...only('orgVenue', 'read', signedIn),
  ...only('orgVenue', 'update', ['owner', 'admin'], { name: 'x' }),

  ...only('dispatchLog', 'read', ['owner', 'admin']),
  ...only('dispatchLog', 'delete', ['owner', 'admin']),
  ...only('dispatchLog', 'create', signedIn, { userId: '$self' }),
  { who: 'stranger', op: 'create', record: 'dispatchLog', data: { userId: '$owner' }, allowed: false },

  ...only('auditRow', 'read', ['admin']),
  ...only('auditRow', 'update', [], { action: 'x' }),
  ...only('auditRow', 'delete', []),
  ...only('auditRow', 'create', signedIn, { uid: '$self' }),
  { who: 'stranger', op: 'create', record: 'auditRow', data: { uid: '$owner' }, allowed: false },

  ...only('setting', 'read', signedIn),
  ...only('setting', 'update', ['admin'], { list: [] }),
  ...only('setting', 'create', ['admin']),
  ...only('setting', 'delete', ['admin']),

  ...only('person', 'read', ['owner', 'shared', 'stranger', 'admin', 'supervisor']),
  ...only('person', 'update', ['admin'], { name: 'x' }),
  ...only('person', 'create', ['admin']),
  ...only('person', 'delete', ['admin']),
  { who: 'responder', op: 'read', record: 'responderPerson', allowed: true },
  { who: 'responder', op: 'update', record: 'responderPerson', data: { name: 'x' }, allowed: false },
  ...only('rosterNote', 'read', ['admin']),
  ...only('rosterNote', 'update', ['admin'], { notes: 'x' }),

  ...only('calendarEntry', 'read', signedIn),
  ...only('calendarEntry', 'update', ['admin'], { name: 'x' }),
  ...only('calendarEntry', 'create', ['admin']),
  ...only('calendarEntry', 'delete', ['admin']),

  ...only('preset', 'read', signedIn),
  ...only('preset', 'update', ['owner', 'admin'], { name: 'x' }),
  ...only('preset', 'delete', ['owner', 'admin']),
  ...only('preset', 'create', signedIn, { createdBy: '$self' }),
  { who: 'stranger', op: 'create', record: 'preset', data: { createdBy: '$owner' }, allowed: false },
];

/** `$owner`, `$self` and `$now` filled in. */
export function fill(data, ids, who) {
  const value = (v) => (v === '$now' ? Date.now() : v === '$self' ? ids[who] ?? 'nobody' : typeof v === 'string' && v.startsWith('$') ? ids[v.slice(1)] : v);
  return Object.fromEntries(Object.entries(data ?? {}).map(([k, v]) => [k, value(v)]));
}

export const label = ({ who, op, record, data, allowed }) =>
  `${who} ${allowed ? 'may' : "can't"} ${op} ${record}${data && op !== 'read' ? ` (${Object.keys(data).join(', ')})` : ''}`;
