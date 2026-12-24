#!/usr/bin/env node
/**
 * setup-pocketbase.js
 *
 * Creates all collections required by CrowdCAD in a running PocketBase instance,
 * and applies the access rules that keep editing/ending someone else's venue or
 * event to their owner or an admin only (mirrors firestore.rules — see the rule
 * constants below). Run this once after starting PocketBase for the first time,
 * or any time you want to ensure the schema and rules are up to date — the
 * script is fully idempotent, and re-applies its rules on every run even to
 * collections that already existed.
 *
 * Prerequisites:
 *   - PocketBase is running and reachable at PB_URL
 *   - A superadmin account exists (created with `./pocketbase superuser upsert`)
 *
 * Usage:
 *   PB_URL=http://192.168.x.x:8090 \
 *   PB_ADMIN_EMAIL=admin@example.com \
 *   PB_ADMIN_PASSWORD=YourPassword! \
 *   node scripts/setup-pocketbase.js
 *
 * All three env vars can also be placed in a .env.local file — the script will
 * read it automatically when dotenv is available.
 */

// Optional: load .env.local if present (dotenv is already a dev dependency)
try {
  require('dotenv').config({ path: require('path').join(__dirname, '..', '.env.local') });
} catch {
  // dotenv not available — rely on env vars being set externally
}

const PB_URL = (process.env.PB_URL ?? 'http://127.0.0.1:8090').replace(/\/$/, '');
const ADMIN_EMAIL = process.env.PB_ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.PB_ADMIN_PASSWORD;

if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error(
    'Error: PB_ADMIN_EMAIL and PB_ADMIN_PASSWORD must be set.\n' +
      'Example:\n' +
      '  PB_URL=http://192.168.x.x:8090 \\\n' +
      '  PB_ADMIN_EMAIL=admin@example.com \\\n' +
      '  PB_ADMIN_PASSWORD=YourPassword! \\\n' +
      '  node scripts/setup-pocketbase.js',
  );
  process.exit(1);
}

async function pbFetch(apiPath, options = {}) {
  const res = await fetch(`${PB_URL}${apiPath}`, options);
  return res;
}

// Access rules applied to every collection this script manages. These mirror
// firestore.rules exactly, so a self-hosted PocketBase deployment gets the
// same "only the owner or an admin can edit important things" guarantees as
// the Firebase backend does — this is the only backend config a self-hoster
// forking this repo actually runs, so it needs to be correct standalone,
// not just documented as a manual follow-up step.
// Signed in with a normal account (`users`): a record of any other auth collection would otherwise
// pass `@request.auth.id != ""` too.
const AUTH_RULE = '(@request.auth.id != "" && @request.auth.collectionName = "users")';

// A record's own `userId` field must match the requester, or the requester
// must be an admin. Used for venues (update/delete) and dispatchLogs
// (list/view/update/delete) — anything owner-scoped with no broader sharing
// concept.
const OWNER_OR_ADMIN_RULE = `${AUTH_RULE} && (userId = @request.auth.id || @request.auth.isAdmin = true)`;

// Creating a record requires naming yourself as its owner, not someone else
// — mirrors firestore.rules' create rules for venues/events/dispatchLogs.
const SELF_OWNED_CREATE_RULE = `${AUTH_RULE} && @request.body.userId = @request.auth.id`;

// Event fields that control who owns, can see, or can end an event — a
// shared user or org-event member (anyone the app lets into the dispatch
// view besides the owner/admin) must not be able to touch these via a
// direct write, even though they need broad write access to ordinary
// dispatch fields (calls, staff/supervisor status, equipment) for
// dispatching to work at all. Mirrors firestore.rules'
// isEventProtectedFieldsUnchanged(). The legal hold fields too
// (src/lib/records/client.ts): only the owner or an admin places or releases one.
const EVENT_PROTECTED_FIELDS = ['userId', 'sharedWith', 'isOrgEvent', 'ended', 'endedAt', 'mapMode', 'legalHold', 'legalHoldAt', 'legalHoldBy'];
const EVENT_PROTECTED_FIELDS_UNTOUCHED = EVENT_PROTECTED_FIELDS.map(
  (field) => `@request.body.${field}:isset = false`,
).join(' && ');

// Who may see an event or a venue: its owner, someone it's shared with, everyone
// for an org-wide one, or an admin. Mirrors firestore.rules' isEventVisibleToUser()
// and isVenueVisibleToUser() (PocketBase installs have no organizations).
const visibleRule = (orgFlag) =>
  `${AUTH_RULE} && (userId = @request.auth.id || sharedWith ~ @request.auth.email || ${orgFlag} = true || @request.auth.isAdmin = true)`;

const EVENT_UPDATE_RULE =
  `${AUTH_RULE} && (` +
  `userId = @request.auth.id || @request.auth.isAdmin = true || ` +
  `((sharedWith ~ @request.auth.email || isOrgEvent = true) && ${EVENT_PROTECTED_FIELDS_UNTOUCHED})` +
  `)`;

// Member roles (src/lib/roles.ts, Settings > Roles). Admins may do
// everything. Anyone else's `role` is 'supervisor', 'dispatcher' or
// 'responder'; '' is an account from before roles and counts as a dispatcher.
// What each role may do is in the settings record `rolepermissions`
// (value.<role>.<permission>), which this script makes with the defaults and
// the app always writes in full. Mirrors firestore.rules' roleMay().
const ROLE_PERMISSIONS_ID = 'rolepermissions';
const STAFF_ROLES = ['supervisor', 'dispatcher', 'responder'];
const ROLE_PERMISSIONS = ['viewEvents', 'createEvents', 'viewPastEvents', 'exportEventLogs', 'viewRoster'];
const DEFAULT_ROLE_PERMISSIONS = Object.fromEntries(
  STAFF_ROLES.map((role) => [role, Object.fromEntries(ROLE_PERMISSIONS.map((p) => [p, role !== 'responder']))]),
);
const ROLE_CONDITIONS = {
  dispatcher: "(@request.auth.role = '' || @request.auth.role = 'dispatcher')",
  supervisor: "@request.auth.role = 'supervisor'",
  responder: "@request.auth.role = 'responder'",
};
const MAY = (permission) =>
  '(@request.auth.isAdmin = true || ' +
  STAFF_ROLES.map((role) => {
    const rp = `@collection.settings:rp_${role}_${permission}`;
    return `(${ROLE_CONDITIONS[role]} && ${rp}.id ?= '${ROLE_PERMISSIONS_ID}' && ${rp}.value.${role}.${permission} ?= true)`;
  }).join(' || ') +
  ')';

// TAK bridge accounts (in development, optional) are users with
// role = 'bridge'. They never read or write events; see the TAK section at
// the end of main() and docs/tak-integration/data-contract.md.
const NOT_BRIDGE = "@request.auth.role != 'bridge'";

// The built-in `users` auth collection. `isAdmin` is carved out of a
// self-write everywhere below — without that, any signed-up user could set
// `isAdmin: true` on their own record directly via the API (the Profile >
// Admin panel's "self or admin" buttons are a client-side convenience only)
// and grant themselves full admin rights, including editing or deleting
// any other user's venues/events. Only an existing admin may set `isAdmin`
// on anyone, self included. Mirrors firestore.rules' /users/{userId} rule.
const USERS_RULES = {
  listRule: `${AUTH_RULE} && (id = @request.auth.id || @request.auth.isAdmin = true)`,
  viewRule: `${AUTH_RULE} && (id = @request.auth.id || @request.auth.isAdmin = true)`,
  // Left open for public sign-up (PocketBase's own default), but a create
  // request can't set isAdmin to true on the new account.
  // A create request can't set isAdmin, and a new account is a responder
  // (src/lib/roles.ts): only an admin can make any other role, such as a TAK
  // bridge account (role = 'bridge').
  createRule:
    '(@request.body.isAdmin:isset = false || @request.body.isAdmin = false) && ' +
    "(@request.body.role = 'responder' || @request.auth.isAdmin = true)",
  updateRule:
    `${AUTH_RULE} && (` +
    `@request.auth.isAdmin = true || ` +
    `(id = @request.auth.id && @request.body.isAdmin:isset = false && @request.body.role:isset = false)` +
    `)`,
  deleteRule: `${AUTH_RULE} && (id = @request.auth.id || @request.auth.isAdmin = true)`,
};

const AUDIT_READ_RULE =
  `${AUTH_RULE} && (@request.auth.isAdmin = true || ` +
  `(eventId != "" && @collection.events:own.id ?= eventId && @collection.events:own.userId ?= @request.auth.id))`;

// Settings: read by every signed-in normal account (certifications at event
// creation, the security and retention settings); written only by admins. The
// home page logo (id homepagelogoset, src/lib/homeLogo.ts) shows before sign-in,
// so anyone can view that one record.
const SETTINGS_RULES = {
  listRule: AUTH_RULE,
  viewRule: `id = "homepagelogoset" || (${AUTH_RULE})`,
  createRule: `${AUTH_RULE} && @request.auth.isAdmin = true`,
  updateRule: `${AUTH_RULE} && @request.auth.isAdmin = true`,
  deleteRule: `${AUTH_RULE} && @request.auth.isAdmin = true`,
};

async function getAdminToken() {
  const res = await pbFetch('/api/collections/_superusers/auth-with-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identity: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Superadmin authentication failed: ${res.status} — ${body}`);
  }
  const { token } = await res.json();
  return token;
}

async function ensureCollection(headers, name, fields, rules, indexes = []) {
  const check = await pbFetch(`/api/collections/${name}`, { headers });
  if (check.ok) {
    console.log(`  [skip]   ${name} — already exists`);
    // Fields added since it was created come first: its rules may name them,
    // and PocketBase refuses a rule that names an unknown field.
    const existing = (await check.json()).fields || [];
    for (const field of fields) {
      if (!existing.some((f) => f.name === field.name)) await ensureField(headers, name, field);
    }
    // The collection already existed (e.g. from an earlier run of this
    // script, before its rules were tightened) — bring its rules up to
    // date too, instead of only ever setting them at creation time.
    await ensureRules(headers, name, rules);
    await ensureIndexes(headers, name, indexes);
    return;
  }

  const authRule = '@request.auth.id != ""';
  const res = await pbFetch('/api/collections', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      name,
      type: 'base',
      fields,
      // Restrict access to authenticated users by default.
      // Adjust these rules in the PocketBase admin UI to match your security policy.
      // An explicit null (superusers only) is kept; only a missing rule falls back.
      listRule: rules && 'listRule' in rules ? rules.listRule : authRule,
      viewRule: rules && 'viewRule' in rules ? rules.viewRule : authRule,
      createRule: rules && 'createRule' in rules ? rules.createRule : authRule,
      updateRule: rules && 'updateRule' in rules ? rules.updateRule : authRule,
      deleteRule: rules && 'deleteRule' in rules ? rules.deleteRule : authRule,
      indexes,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Failed to create collection '${name}': ${res.status} — ${body}`);
  }
  console.log(`  [create] ${name}`);
}

/** Adds any of `indexes` (CREATE INDEX statements) missing from an existing collection. */
async function ensureIndexes(headers, collectionName, indexes) {
  if (!indexes || indexes.length === 0) return;
  const res = await pbFetch(`/api/collections/${collectionName}`, { headers });
  if (!res.ok) throw new Error(`Failed to read collection '${collectionName}': ${res.status}`);
  const collection = await res.json();
  const existing = collection.indexes || [];
  const missing = indexes.filter((i) => !existing.includes(i));
  if (missing.length === 0) return;
  const patchRes = await pbFetch(`/api/collections/${collectionName}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ indexes: [...existing, ...missing] }),
  });
  if (!patchRes.ok) {
    const body = await patchRes.text();
    throw new Error(`Failed to add indexes to '${collectionName}': ${patchRes.status} — ${body}`);
  }
  console.log(`  [update] ${collectionName} indexes`);
}

const RULE_KEYS = ['listRule', 'viewRule', 'createRule', 'updateRule', 'deleteRule'];

/**
 * Brings an existing collection's API rules in line with `rules` (only the
 * keys present in `rules` are considered — omit a key to leave whatever
 * that rule is currently set to alone). Used both to retrofit a collection
 * that already existed under looser rules from an earlier run of this
 * script, and to (re-)apply rules to a collection this script doesn't
 * create itself, like the built-in `users` auth collection.
 */
async function ensureRules(headers, collectionName, rules) {
  if (!rules) return;

  const res = await pbFetch(`/api/collections/${collectionName}`, { headers });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Failed to read collection '${collectionName}': ${res.status} — ${body}`);
  }
  const collection = await res.json();

  const patch = {};
  for (const key of RULE_KEYS) {
    if (key in rules && collection[key] !== rules[key]) {
      patch[key] = rules[key];
    }
  }

  if (Object.keys(patch).length === 0) {
    console.log(`  [skip]   ${collectionName} rules — already up to date`);
    return;
  }

  const patchRes = await pbFetch(`/api/collections/${collectionName}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(patch),
  });
  if (!patchRes.ok) {
    const body = await patchRes.text();
    throw new Error(`Failed to update rules for '${collectionName}': ${patchRes.status} — ${body}`);
  }
  console.log(`  [update] ${collectionName} rules — ${Object.keys(patch).join(', ')}`);
}

// Creates a record with a fixed id when it doesn't exist yet. An existing
// record is left exactly as it is (an admin may have changed it since).
async function ensureRecord(headers, collectionName, id, data) {
  const check = await pbFetch(`/api/collections/${collectionName}/records/${id}`, { headers });
  if (check.ok) {
    console.log(`  [skip]   ${collectionName}/${id} — already exists`);
    return;
  }
  if (check.status !== 404) {
    throw new Error(`Failed to check '${collectionName}/${id}': ${check.status} — ${await check.text()}`);
  }
  const res = await pbFetch(`/api/collections/${collectionName}/records`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ id, ...data }),
  });
  if (!res.ok) {
    throw new Error(`Failed to create '${collectionName}/${id}': ${res.status} — ${await res.text()}`);
  }
  console.log(`  [add]    ${collectionName}/${id}`);
}

async function ensureField(headers, collectionName, field) {
  const res = await pbFetch(`/api/collections/${collectionName}`, { headers });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Failed to read collection '${collectionName}': ${res.status} — ${body}`);
  }
  const collection = await res.json();
  const existing = collection.fields || [];
  if (existing.some((f) => f.name === field.name)) {
    console.log(`  [skip]   ${collectionName}.${field.name} — already exists`);
    return;
  }

  const patchRes = await pbFetch(`/api/collections/${collectionName}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ fields: [...existing, field] }),
  });
  if (!patchRes.ok) {
    const body = await patchRes.text();
    throw new Error(`Failed to add field '${field.name}' to '${collectionName}': ${patchRes.status} — ${body}`);
  }
  console.log(`  [add]    ${collectionName}.${field.name}`);
}


// Two-step sign-in (Profile > Admin > Security, src/lib/securitySettings.ts):
// PocketBase's own MFA, password then a one-time code sent by email. The
// MFA rule reads the security settings record, so the server refuses a token
// without the code whenever an admin has asked for it ('admins' or
// 'everyone'), and changing the setting in the app takes effect at each
// account's next sign-in with no restart. With the setting off (or no
// record) nothing changes. Sending codes needs SMTP (Settings > Mail
// settings); the app makes an admin receive a test code before turning it on.
//
// One-time codes also let an account sign in with an emailed code alone
// through the API, which is no weaker than the password-reset email.
const MFA_EXEMPT = [
];
const MFA_RULE = [
  "@collection.settings:sec.id ?= 'securitysetting'",
  "(@collection.settings:sec.value.mfa ?= 'everyone' || (@collection.settings:sec.value.mfa ?= 'admins' && isAdmin = true))",
  ...MFA_EXEMPT,
].join(' && ');

/** Batch requests on: a change to several documents saves all at once (src/lib/services/pocketbase/commitWrites.ts). */
async function ensureBatchRequests(headers) {
  const res = await pbFetch('/api/settings', {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ batch: { enabled: true, maxRequests: 100, timeout: 10, maxBodySize: 0 } }),
  });
  if (!res.ok) throw new Error(`Failed to turn on batch requests: ${res.status} — ${await res.text()}`);
}

async function ensureTwoStepSignIn(headers) {
  const res = await pbFetch('/api/collections/users', {
    method: 'PATCH',
    headers,
    body: JSON.stringify({
      mfa: { enabled: true, duration: 1800, rule: MFA_RULE },
      otp: { enabled: true, duration: 300, length: 6 },
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Failed to set up two-step sign-in on 'users': ${res.status} — ${body}`);
  }
  console.log('  [update] users two-step sign-in (follows the security settings; off until an admin turns it on)');
}

async function main() {
  console.log(`Connecting to PocketBase at ${PB_URL} ...`);

  let token;
  try {
    token = await getAdminToken();
  } catch (err) {
    console.error(`\nAuthentication error: ${err.message}`);
    console.error('Make sure PocketBase is running and the credentials are correct.');
    process.exit(1);
  }

  console.log('Authenticated. Setting up collections...\n');

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  // `role` on `users` comes first: the rules below refer to
  // @request.auth.role, and PocketBase rejects rules naming unknown fields.
  await ensureField(headers, 'users', { name: 'role', type: 'text' });

  // Settings first: the events and roster rules read the role permissions record in it (MAY above).
  await ensureCollection(
    headers,
    'settings',
    [
      { name: 'key', type: 'text', required: true },
      { name: 'list', type: 'json' },
      { name: 'value', type: 'json' },
    ],
    SETTINGS_RULES,
  );

  // `value` holds a setting that isn't a list: the security settings record
  // (id `securitysetting`, src/lib/securitySettings.ts).
  await ensureField(headers, 'settings', { name: 'value', type: 'json' });
  // Role permissions (src/lib/roles.ts) with the defaults, so the record the rules read always exists.
  await ensureRecord(headers, 'settings', ROLE_PERMISSIONS_ID, { key: 'rolePermissions', value: DEFAULT_ROLE_PERMISSIONS });

  await ensureCollection(
    headers,
    'venues',
    [
      { name: 'name', type: 'text', required: true },
      { name: 'userId', type: 'text' },
      { name: 'equipment', type: 'json' },
      { name: 'layers', type: 'json' },
      { name: 'posts', type: 'json' },
      { name: 'mapUrl', type: 'text' },
      { name: 'sharedWith', type: 'json' },
      { name: 'isOrgVenue', type: 'bool' },
      { name: 'offlineMaps', type: 'bool' },
      { name: 'setupSteps', type: 'json' },
      { name: 'vehiclesEnabled', type: 'bool' },
      { name: 'vehicles', type: 'json' },
    ],
    {
      // Reading a venue needs one of the app's access paths (visibleRule
      // above). Only the creator or an admin may create/update/delete one, so
      // someone it's shared with can't edit or delete another person's venue.
      listRule: visibleRule('isOrgVenue'),
      viewRule: visibleRule('isOrgVenue'),
      createRule: SELF_OWNED_CREATE_RULE,
      updateRule: OWNER_OR_ADMIN_RULE,
      deleteRule: OWNER_OR_ADMIN_RULE,
    },
  );

  // `isOrgVenue` on `venues` — set for deployments where this collection
  // already existed before the field was added above.
  await ensureField(headers, 'venues', { name: 'isOrgVenue', type: 'bool' });
  // Same, for offline maps (src/lib/offline/maps.ts).
  await ensureField(headers, 'venues', { name: 'offlineMaps', type: 'bool' });
  await ensureField(headers, 'venues', { name: 'setupSteps', type: 'json' });
  // Same, for vehicles (src/lib/vehicles.ts).
  await ensureField(headers, 'venues', { name: 'vehiclesEnabled', type: 'bool' });
  await ensureField(headers, 'venues', { name: 'vehicles', type: 'json' });
  // Default hospitals for an MCI at the venue (venue setup).
  await ensureField(headers, 'venues', { name: 'defaultHospitals', type: 'json' });
  // The venue's details (venue setup's first step), shown on its overview.
  await ensureField(headers, 'venues', { name: 'description', type: 'text', max: 2000 });
  await ensureField(headers, 'venues', { name: 'address', type: 'text', max: 300 });
  await ensureField(headers, 'venues', { name: 'contactInfo', type: 'text', max: 500 });
  await ensureField(headers, 'venues', { name: 'leads', type: 'json' });

  await ensureCollection(
    headers,
    'events',
    [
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
    ],
    {
      // Read needs one of the app's access paths, like venues. Update is
      // field-limited for anyone who isn't the owner or an admin: a shared
      // user or org-event member can dispatch (write ordinary fields), but
      // can't touch who owns/can see/can end the event or its legal hold.
      // See EVENT_UPDATE_RULE above (mirrors firestore.rules). An event on
      // legal hold can't be deleted. TAK bridge accounts never read or
      // write events (NOT_BRIDGE).
      // Member roles (MAY above): viewing and dispatching need "View events",
      // setting one up "Start new events".
      listRule: `${visibleRule('isOrgEvent')} && ${NOT_BRIDGE} && ${MAY('viewEvents')}`,
      viewRule: `${visibleRule('isOrgEvent')} && ${NOT_BRIDGE} && ${MAY('viewEvents')}`,
      createRule: `${SELF_OWNED_CREATE_RULE} && ${NOT_BRIDGE} && ${MAY('createEvents')}`,
      updateRule: `${EVENT_UPDATE_RULE} && ${NOT_BRIDGE} && ${MAY('viewEvents')}`,
      deleteRule: `${OWNER_OR_ADMIN_RULE} && ${NOT_BRIDGE} && legalHold != true && ${MAY('viewEvents')}`,
    },
  );

  // `clinics` on `events` — set for deployments where this collection
  // already existed before the field was added above.
  await ensureField(headers, 'events', { name: 'clinics', type: 'json' });
  // Same, for `dispatchZones` (map zones support).
  await ensureField(headers, 'events', { name: 'dispatchZones', type: 'json' });
  // Same, for `eventLog` (notes typed into the dispatch Log view).
  await ensureField(headers, 'events', { name: 'eventLog', type: 'json' });
  // Same, for vehicles (src/lib/vehicles.ts).
  await ensureField(headers, 'events', { name: 'vehiclesEnabled', type: 'bool' });
  await ensureField(headers, 'events', { name: 'eventVehicles', type: 'json' });

  // `isOrgEvent`/`ended`/`endedAt` on `events` — set for deployments where
  // this collection already existed before these fields were added above.
  // Without them, "Designate as org event" and "End Event" silently no-op:
  // PocketBase drops any field in an update request that isn't part of the
  // collection's schema, so the field never actually persists even though
  // the request itself succeeds.
  await ensureField(headers, 'events', { name: 'isOrgEvent', type: 'bool' });
  await ensureField(headers, 'events', { name: 'ended', type: 'bool' });
  await ensureField(headers, 'events', { name: 'endedAt', type: 'number' });
  // `mapMode` on `events` ('standard' | 'tak'; unset means standard) — set
  // for deployments where this collection existed before TAK support.
  await ensureField(headers, 'events', { name: 'mapMode', type: 'text' });
  // Attendance, typed on the summary page (calls per 1,000 attendees).
  await ensureField(headers, 'events', { name: 'attendance', type: 'number' });
  // Event setup's default hospitals (optional), which an MCI's hospital list starts with.
  await ensureField(headers, 'events', { name: 'defaultHospitals', type: 'json' });
  // The event's schedule (event setup's start, end and call times).
  await ensureField(headers, 'events', { name: 'scheduleStart', type: 'number' });
  await ensureField(headers, 'events', { name: 'scheduleEnd', type: 'number' });
  await ensureField(headers, 'events', { name: 'callTime', type: 'text', max: 5 });
  // When the event was made, and its surges (history and thresholds). The numbers are json fields on purpose: an
  // unset number field reads back as 0, which would put every older event over its surge threshold.
  await ensureField(headers, 'events', { name: 'createdAt', type: 'text' });
  await ensureField(headers, 'events', { name: 'surgeLimitPercent', type: 'json' });
  await ensureField(headers, 'events', { name: 'pendingTransportSurgeThreshold', type: 'json' });
  await ensureField(headers, 'events', { name: 'unassignedCallSurgeSeconds', type: 'json' });
  await ensureField(headers, 'events', { name: 'manualSurgeActive', type: 'bool' });
  await ensureField(headers, 'events', { name: 'manualSurgeStartedAt', type: 'json' });
  await ensureField(headers, 'events', { name: 'surgeLog', type: 'json' });

  await ensureCollection(
    headers,
    'dispatchLogs',
    [
      { name: 'eventId', type: 'text' },
      { name: 'userId', type: 'text' },
      { name: 'data', type: 'json' },
    ],
    {
      // Owner-scoped in both directions (matches firestore.rules) — these
      // are raw interaction logs, not something even a shared/org-event
      // dispatcher needs to read or write.
      listRule: OWNER_OR_ADMIN_RULE,
      viewRule: OWNER_OR_ADMIN_RULE,
      createRule: SELF_OWNED_CREATE_RULE,
      updateRule: OWNER_OR_ADMIN_RULE,
      deleteRule: OWNER_OR_ADMIN_RULE,
    },
  );

  // `userId` on `dispatchLogs` — set for deployments where this collection
  // already existed before the field was added above; the app's own query
  // for a user's dispatch logs (Profile > Security) filters on it.
  await ensureField(headers, 'dispatchLogs', { name: 'userId', type: 'text' });

  // Audit log (src/lib/services/audit.ts): append-only. An account
  // records rows only as itself; admins read every row, and an event's owner
  // the rows about that event (its full record export); no one can edit or
  // delete a row through the API (null = superusers only, which is how the
  // server's retention purge writes its rows). Mirrors firestore.rules.
  await ensureCollection(
    headers,
    'audit',
    [
      { name: 't', type: 'number', required: true },
      { name: 'uid', type: 'text', required: true },
      { name: 'actor', type: 'text' },
      { name: 'action', type: 'text', required: true, max: 64 },
      { name: 'target', type: 'text', max: 200 },
      { name: 'eventId', type: 'text' },
      { name: 'detail', type: 'text', max: 500 },
    ],
    {
      listRule: AUDIT_READ_RULE,
      viewRule: AUDIT_READ_RULE,
      createRule: `${AUTH_RULE} && @request.body.uid = @request.auth.id`,
      updateRule: null,
      deleteRule: null,
    },
    ['CREATE INDEX idx_audit_t ON audit (t)'],
  );

  // Staff roster (src/lib/roster.ts): names, licensure and contact details of
  // the organization's staff. Admins read and write everything; a role with
  // "See the whole roster" reads every entry; anyone else signed in reads only
  // the entry with their own sign-in email. `role` shows the person's role
  // (src/lib/roles.ts). Notes are kept apart (rosterNotes), for admins only.
  // Mirrors firestore.rules.
  const ROSTER_RULE = `${AUTH_RULE} && @request.auth.isAdmin = true`;
  const ROSTER_READ_RULE = `${AUTH_RULE} && (${MAY('viewRoster')} || (email != "" && email = @request.auth.email))`;
  await ensureCollection(
    headers,
    'roster',
    [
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
    { listRule: ROSTER_READ_RULE, viewRule: ROSTER_READ_RULE, createRule: ROSTER_RULE, updateRule: ROSTER_RULE, deleteRule: ROSTER_RULE },
  );
  await ensureCollection(
    headers,
    'rosterNotes',
    [{ name: 'notes', type: 'text', max: 1000 }],
    { listRule: ROSTER_RULE, viewRule: ROSTER_RULE, createRule: ROSTER_RULE, updateRule: ROSTER_RULE, deleteRule: ROSTER_RULE },
  );

  // The calendar (src/lib/calendar.ts): one small entry per event, so everyone
  // signed in sees what is on; only admins write. Mirrors firestore.rules.
  await ensureCollection(
    headers,
    'calendar',
    [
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
    { listRule: AUTH_RULE, viewRule: AUTH_RULE, createRule: ROSTER_RULE, updateRule: ROSTER_RULE, deleteRule: ROSTER_RULE },
  );

  await ensureCollection(headers, '_storage', [
    { name: 'path', type: 'text', required: true },
    { name: 'file', type: 'file', options: { maxSelect: 1, maxSize: 52428800 } },
  ]);


  // The security settings record, with everything off, so it always exists. A
  // missing document makes every page that reads it wait: the app keeps
  // checking for one for 30 seconds before it decides it isn't there.
  await ensureRecord(headers, 'settings', 'securitysetting', { key: 'security', value: { idleLockMinutes: 0, mfa: 'off' } });

  // Custom dispatch vocabulary presets (src/lib/dispatchVocabulary): every
  // signed-in account reads them, the creator or an admin changes them.
  // Mirrors firestore.rules' /dispatchVocabularyPresets.
  await ensureCollection(
    headers,
    'dispatchVocabularyPresets',
    [
      { name: 'name', type: 'text', max: 200 },
      { name: 'terms', type: 'json' },
      { name: 'createdBy', type: 'text' },
      { name: 'createdByName', type: 'text', max: 200 },
      { name: 'basedOn', type: 'text' },
      { name: 'createdAt', type: 'number' },
    ],
    {
      listRule: AUTH_RULE,
      viewRule: AUTH_RULE,
      createRule: `${AUTH_RULE} && @request.body.createdBy = @request.auth.id`,
      updateRule: `${AUTH_RULE} && (createdBy = @request.auth.id || @request.auth.isAdmin = true)`,
      deleteRule: `${AUTH_RULE} && (createdBy = @request.auth.id || @request.auth.isAdmin = true)`,
    },
  );

  // `isAdmin` on the built-in `users` auth collection — grants access to the
  // Profile > Admin section. Grant it per-user via scripts/setAdminPocketbase.js
  // (or the Manage Admins panel, once at least one admin exists).
  await ensureField(headers, 'users', { name: 'isAdmin', type: 'bool' });

  // `dispatchVocabularyPresetId` on `users` — stores the dispatcher's chosen
  // dispatch-language preset (see src/hooks/useDispatchVocabulary.ts). Without
  // this field, PocketBase silently drops it from update requests since it's
  // not in the users schema, which also triggers an authStore refresh (PocketBase
  // auto-syncs authStore on updates to the authenticated user's own record) that
  // immediately reloads the stale preset from the server and undoes the change.
  await ensureField(headers, 'users', { name: 'dispatchVocabularyPresetId', type: 'text' });

  // List/View/Update/Delete on `users` — applied automatically now (used to
  // be a manual admin-UI step, easy to forget on a fresh deployment). See
  // USERS_RULES above for what this closes off and why. Create is
  // deliberately left alone otherwise — PocketBase's own default already
  // allows public sign-up, which this app depends on.
  await ensureRules(headers, 'users', USERS_RULES);


  await ensureTwoStepSignIn(headers);
  await ensureBatchRequests(headers);

  console.log('\nDone. CrowdCAD collections are ready, with owner/admin-scoped access rules applied automatically.');
  console.log(
    'This script re-applies those rules every time it runs, so a manual change to venues/events/dispatchLogs/users\n' +
      "rules in the admin UI (Collections > <name> > API Rules) will be reverted on the next run — that's by design,\n" +
      'so a deployment can never silently drift away from these guarantees. If you need different rules, this file\n' +
      '(scripts/setup-pocketbase.js) is the place to change them, not the admin UI.',
  );
  console.log(
    "\nForgot-password emails: PocketBase's default reset-password email links to its\n" +
      "own admin UI, not this app. In the admin UI go to Collections > users > Options >\n" +
      'Email templates > Reset password, and change the action URL to:\n' +
      '  {APP_URL}/reset-password?token={TOKEN}\n' +
      "(replace {APP_URL} with your deployed app's URL). Also configure Settings > Mail\n" +
      "settings with real SMTP credentials — without it, PocketBase can't send these\n" +
      'emails at all. Neither of these is set automatically for the same reason as above.',
  );
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
