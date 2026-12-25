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

const { COLLECTIONS, USER_FIELDS } = require('./pocketbase-schema');
const { ensureTwoStep } = require('./pocketbase-two-step');
const { AUTH_RULE, EMAIL_TRUSTED, MAY, ROLE_PERMISSIONS_ID, sharedWithRequester } = require('./pocketbase-rules');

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
  `${AUTH_RULE} && (userId = @request.auth.id || ${sharedWithRequester()} || ${orgFlag} = true || @request.auth.isAdmin = true)`;

const EVENT_UPDATE_RULE =
  `${AUTH_RULE} && (` +
  `userId = @request.auth.id || @request.auth.isAdmin = true || ` +
  `((${sharedWithRequester()} || isOrgEvent = true) && ${EVENT_PROTECTED_FIELDS_UNTOUCHED})` +
  `)`;

// A save that names the version it was made from (`basedOn`) is refused once someone else has saved since, so two
// dispatchers saving at once can't overwrite each other (src/lib/services/pocketbase/docPaths.ts, versionOf).
// PocketBase stamps `savedAt` itself on every save.
const NOT_STALE = '(@request.body.basedOn:isset = false || @request.body.basedOn = savedAt)';

// Added to the rules of what the server routes of extension packs write.
let OR_SERVER = '';

// Member roles: the record MAY (scripts/pocketbase-rules.js) reads, with its defaults.
const STAFF_ROLES = ['supervisor', 'dispatcher', 'responder'];
const ROLE_PERMISSIONS = ['viewEvents', 'createEvents', 'viewPastEvents', 'exportEventLogs', 'viewRoster'];
const DEFAULT_ROLE_PERMISSIONS = Object.fromEntries(
  STAFF_ROLES.map((role) => [role, Object.fromEntries(ROLE_PERMISSIONS.map((p) => [p, role !== 'responder']))]),
);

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
    "(@request.body.role = 'responder' || @request.auth.isAdmin = true) && " +
    // Only an admin vouches for an address (EMAIL_TRUSTED).
    '(@request.body.approvedEmail:isset = false || @request.body.approvedEmail = "" || @request.auth.isAdmin = true)' +
    '',
  updateRule:
    `${AUTH_RULE} && (` +
    `@request.auth.isAdmin = true || ` +
    `(id = @request.auth.id && @request.body.isAdmin:isset = false && @request.body.role:isset = false && @request.body.approvedEmail:isset = false)` +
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


/** Batch requests on: a change to several documents saves all at once (src/lib/services/pocketbase/commitWrites.ts). */
async function ensureBatchRequests(headers) {
  const res = await pbFetch('/api/settings', {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ batch: { enabled: true, maxRequests: 100, timeout: 10, maxBodySize: 0 } }),
  });
  if (!res.ok) throw new Error(`Failed to turn on batch requests: ${res.status} — ${await res.text()}`);
}

/**
 * Accounts from before addresses were checked keep what's shared with them, once: the events rule doesn't ask for a
 * known address yet. Admins see them in Settings > People and can take it back.
 */
async function keepExistingAccounts(headers) {
  const events = await pbFetch('/api/collections/events', { headers });
  if (!events.ok || String((await events.json()).listRule).includes('approvedEmail')) return;
  const filter = encodeURIComponent('verified = false && approvedEmail = ""');
  let kept = 0;
  for (;;) {
    // Each one updated leaves the filter, so the first page is always the next batch.
    const res = await pbFetch(`/api/collections/users/records?perPage=200&filter=${filter}`, { headers });
    if (!res.ok) throw new Error(`Failed to list accounts: ${res.status} — ${await res.text()}`);
    const { items } = await res.json();
    if (!items.length) break;
    for (const { id } of items) {
      const saved = await pbFetch(`/api/collections/users/records/${id}`, { method: 'PATCH', headers, body: JSON.stringify({ approvedEmail: 'before' }) });
      if (!saved.ok) throw new Error(`Failed to update account ${id}: ${saved.status} — ${await saved.text()}`);
      kept++;
    }
  }
  if (kept) console.log(`  [update] ${kept} existing account(s) keep shared access without a confirmed email. Settings > People lists them.`);
}

/** PocketBase's own emails link to its admin screens; these open the app's pages. A link someone changed is left alone. */
async function fixEmailLinks(headers) {
  const res = await pbFetch('/api/collections/users', { headers });
  if (!res.ok) throw new Error(`Failed to read 'users': ${res.status} — ${await res.text()}`);
  const users = await res.json();
  const links = {
    resetPasswordTemplate: ['{APP_URL}/_/#/auth/confirm-password-reset/{TOKEN}', '{APP_URL}/reset-password#token={TOKEN}'],
    verificationTemplate: ['{APP_URL}/_/#/auth/confirm-verification/{TOKEN}', '{APP_URL}/verify-email#token={TOKEN}'],
  };
  const patch = {};
  for (const [name, [from, to]] of Object.entries(links)) {
    const template = users[name];
    if (template?.body?.includes(from)) patch[name] = { ...template, body: template.body.replaceAll(from, to) };
  }
  if (!Object.keys(patch).length) return;
  const saved = await pbFetch('/api/collections/users', { method: 'PATCH', headers, body: JSON.stringify(patch) });
  if (!saved.ok) throw new Error(`Failed to set the email links: ${saved.status} — ${await saved.text()}`);
  console.log('  [update] users email links');
}

/**
 * Whose address a request came from, for the limit on password guesses (pb_hooks/passwords/limit.js). PB_TRUST_PROXY=on
 * says every request comes through a proxy that writes X-Forwarded-For itself; never set it on a PocketBase people can
 * reach directly, where anyone could claim any address. 'auto' (deploy/server) is on while PocketBase is published on
 * this machine only (PB_PUBLISHED_ON). Unset leaves PocketBase's setting alone.
 */
async function trustProxy(headers) {
  const setting = process.env.PB_TRUST_PROXY;
  const wanted = setting === 'auto' ? (/^(127\.|localhost$|\[?::1)/.test(process.env.PB_PUBLISHED_ON || '') ? 'on' : 'off') : setting;
  if (wanted !== 'on' && wanted !== 'off') return;
  const trustedProxy = { headers: wanted === 'on' ? ['X-Forwarded-For'] : [], useLeftmostIP: false };
  const res = await pbFetch('/api/settings', { method: 'PATCH', headers, body: JSON.stringify({ trustedProxy }) });
  if (!res.ok) throw new Error(`Failed to set the trusted proxy: ${res.status} — ${await res.text()}`);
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

  // Fields are declared in scripts/pocketbase-schema.js; ensureCollection adds the ones an existing collection lacks.
  // Those on `users` come first: the rules below read @request.auth.role, and PocketBase rejects rules naming unknown fields.
  for (const field of USER_FIELDS) await ensureField(headers, 'users', field);
  await keepExistingAccounts(headers);
  await fixEmailLinks(headers);
  await trustProxy(headers);

  // Settings first: the events and roster rules read the role permissions record in it (MAY above).
  await ensureCollection(
    headers,
    'settings',
    COLLECTIONS.settings,
    SETTINGS_RULES,
  );

  // Role permissions (src/lib/roles.ts) with the defaults, so the record the rules read always exists.
  await ensureRecord(headers, 'settings', ROLE_PERMISSIONS_ID, { key: 'rolePermissions', value: DEFAULT_ROLE_PERMISSIONS });

  await ensureCollection(
    headers,
    'venues',
    COLLECTIONS.venues,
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

  await ensureCollection(
    headers,
    'events',
    COLLECTIONS.events,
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
      updateRule: `(${EVENT_UPDATE_RULE} && ${NOT_BRIDGE} && ${MAY('viewEvents')}${OR_SERVER}) && ${NOT_STALE}`,
      deleteRule: `${OWNER_OR_ADMIN_RULE} && ${NOT_BRIDGE} && legalHold != true && ${MAY('viewEvents')}`,
    },
  );

  await ensureCollection(
    headers,
    'dispatchLogs',
    COLLECTIONS.dispatchLogs,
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

  // Audit log (src/lib/services/audit.ts): append-only. An account
  // records rows only as itself; admins read every row, and an event's owner
  // the rows about that event (its full record export); no one can edit or
  // delete a row through the API (null = superusers only, which is how the
  // server's retention purge writes its rows). Mirrors firestore.rules.
  await ensureCollection(
    headers,
    'audit',
    COLLECTIONS.audit,
    {
      listRule: AUDIT_READ_RULE,
      viewRule: AUDIT_READ_RULE,
      createRule: `${AUTH_RULE} && @request.body.uid = @request.auth.id${OR_SERVER}`,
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
  const ROSTER_READ_RULE = `${AUTH_RULE} && (${MAY('viewRoster')} || (email != "" && email = @request.auth.email && ${EMAIL_TRUSTED}))`;
  await ensureCollection(
    headers,
    'roster',
    COLLECTIONS.roster,
    { listRule: ROSTER_READ_RULE, viewRule: ROSTER_READ_RULE, createRule: ROSTER_RULE, updateRule: ROSTER_RULE, deleteRule: ROSTER_RULE },
  );
  await ensureCollection(
    headers,
    'rosterNotes',
    COLLECTIONS.rosterNotes,
    { listRule: ROSTER_RULE, viewRule: ROSTER_RULE, createRule: ROSTER_RULE, updateRule: ROSTER_RULE, deleteRule: ROSTER_RULE },
  );

  // The calendar (src/lib/calendar.ts): one small entry per event, so everyone
  // signed in sees what is on; only admins write. Mirrors firestore.rules.
  await ensureCollection(
    headers,
    'calendar',
    COLLECTIONS.calendar,
    { listRule: AUTH_RULE, viewRule: AUTH_RULE, createRule: ROSTER_RULE, updateRule: ROSTER_RULE, deleteRule: ROSTER_RULE },
  );

  // Uploaded venue maps. Whoever may view or start events uploads them; only the account that uploaded a file, or an
  // admin, replaces or deletes it. One from before `owner` was kept is an admin's to change. The file itself opens
  // from its link, which can't be guessed: boards show it in an <img>, which sends no session.
  const MAPS_READ_RULE = `${AUTH_RULE} && ${MAY('viewEvents')}`;
  const MAPS_CHANGE_RULE = `${AUTH_RULE} && ((owner != "" && owner = @request.auth.id) || @request.auth.isAdmin = true)`;
  await ensureCollection(
    headers,
    '_storage',
    COLLECTIONS._storage,
    {
      listRule: MAPS_READ_RULE,
      viewRule: MAPS_READ_RULE,
      createRule: `${MAPS_READ_RULE} && @request.body.owner = @request.auth.id`,
      updateRule: `${MAPS_CHANGE_RULE} && (@request.body.owner:isset = false || @request.body.owner = owner)`,
      deleteRule: MAPS_CHANGE_RULE,
    },
  );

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
    COLLECTIONS.dispatchVocabularyPresets,
    {
      listRule: AUTH_RULE,
      viewRule: AUTH_RULE,
      createRule: `${AUTH_RULE} && @request.body.createdBy = @request.auth.id`,
      updateRule: `${AUTH_RULE} && (createdBy = @request.auth.id || @request.auth.isAdmin = true)`,
      deleteRule: `${AUTH_RULE} && (createdBy = @request.auth.id || @request.auth.isAdmin = true)`,
    },
  );

  // List/View/Update/Delete on `users` — applied automatically now (used to
  // be a manual admin-UI step, easy to forget on a fresh deployment). See
  // USERS_RULES above for what this closes off and why. Create is
  // deliberately left alone otherwise — PocketBase's own default already
  // allows public sign-up, which this app depends on.
  await ensureRules(headers, 'users', USERS_RULES);


  await ensureTwoStep(pbFetch, headers);
  await ensureBatchRequests(headers);

  console.log('\nDone. CrowdCAD collections are ready, with owner/admin-scoped access rules applied automatically.');
  console.log(
    'This script re-applies those rules every time it runs, so a manual change to venues/events/dispatchLogs/users\n' +
      "rules in the admin UI (Collections > <name> > API Rules) will be reverted on the next run — that's by design,\n" +
      'so a deployment can never silently drift away from these guarantees. If you need different rules, this file\n' +
      '(scripts/setup-pocketbase.js) is the place to change them, not the admin UI.',
  );
  console.log(
    '\nEmail (optional: password resets and address checks) is turned on in the app, in Settings > Email.\n' +
      'Without it, an admin makes reset links and approves new people in Settings > People.',
  );
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
