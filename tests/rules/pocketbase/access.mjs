// Least privilege on PocketBase (#44): the API rules scripts/setup-pocketbase.js applies, checked the way
// tests/rules/access.mjs checks firestore.rules, signing in as each kind of account. Needs a fresh PocketBase
// that the setup script has just set up: run it with npm run test:pocketbase (scripts/scratch-pocketbase.mjs).
import { createHash } from 'node:crypto';

const URL = process.env.PB_URL;
const ADMIN = { email: process.env.PB_ADMIN_EMAIL, password: process.env.PB_ADMIN_PASSWORD };
const PASSWORD = 'Passw0rd!rules';

if (!URL || !ADMIN.email || !ADMIN.password) {
  console.error('Run through scripts/scratch-pocketbase.mjs (npm run test:pocketbase): it needs a fresh, set-up PocketBase.');
  process.exit(2);
}

let n = 0, bad = 0;
const expect = (label, ok, got) => {
  n++;
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: ${got}`);
};
const section = (title) => console.log(`-- ${title}`);

async function api(token, method, path, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = token;
  const r = await fetch(`${URL}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // Not JSON.
  }
  return { status: r.status, json };
}

const ok2xx = (s) => s >= 200 && s < 300;
/** A check that the request was allowed (2xx) or refused (anything else). */
const allowed = async (label, req, want) => {
  const { status } = await req;
  expect(label, ok2xx(status) === want, status);
};
/** A check on whether a list shows a record (PocketBase filters lists by the rule instead of refusing them). */
const sees = async (label, token, collection, id, want) => {
  const { status, json } = await api(token, 'GET', `/api/collections/${collection}/records?perPage=200`);
  const found = ok2xx(status) && (json?.items ?? []).some((r) => r.id === id);
  expect(label, found === want, found ? 'listed' : 'not listed');
};

try {
  const su = (await api(null, 'POST', '/api/collections/_superusers/auth-with-password', { identity: ADMIN.email, password: ADMIN.password })).json.token;
  const create = async (collection, data) => {
    const r = await api(su, 'POST', `/api/collections/${collection}/records`, data);
    if (!ok2xx(r.status)) throw new Error(`seed ${collection}: ${r.status} ${JSON.stringify(r.json)}`);
    return r.json.id;
  };
  const account = async (collection, email, extra = {}) => {
    const id = await create(collection, { email, password: PASSWORD, passwordConfirm: PASSWORD, verified: true, ...extra });
    const auth = await api(null, 'POST', `/api/collections/${collection}/auth-with-password`, { identity: email, password: PASSWORD });
    return { id, token: auth.json.token };
  };

  const owner = await account('users', 'owner@x.org');
  const shared = await account('users', 'shared@x.org');
  const stranger = await account('users', 'stranger@x.org');
  const admin = await account('users', 'admin@x.org', { isAdmin: true });
  // Member roles (src/lib/roles.ts): owner, shared and stranger have no role (accounts from before roles,
  // so dispatchers).
  const responder = await account('users', 'responder@x.org', { role: 'responder' });
  const supervisor = await account('users', 'supervisor@x.org', { role: 'supervisor' });

  const event = (extra = {}) => create('events', { name: 'Game', userId: owner.id, sharedWith: ['shared@x.org'], ended: false, ...extra });
  const e1 = await event();
  const eHeld = await event({ legalHold: true });
  const eOrg = await event({ sharedWith: [], isOrgEvent: true });
  const v1 = await create('venues', { name: 'Stadium', userId: owner.id, sharedWith: ['shared@x.org'] });
  const auditE1 = await create('audit', { t: Date.now(), uid: owner.id, actor: 'owner@x.org', action: 'event.create', eventId: e1 });
  const auditOther = await create('audit', { t: Date.now(), uid: admin.id, actor: 'admin@x.org', action: 'admin.grant' });
  await create('settings', { key: 'certifications', list: ['CPR'] });
  await create('settings', { id: 'homepagelogoset', key: 'homeLogo', value: { dataUrl: '' } });

  section('signed out');
  await allowed("can't view an event", api(null, 'GET', `/api/collections/events/records/${e1}`), false);
  await sees("doesn't list events", null, 'events', e1, false);
  await sees("doesn't list settings", null, 'settings', 'x', false);
  await allowed('views the home page logo', api(null, 'GET', '/api/collections/settings/records/homepagelogoset'), true);
  await sees("doesn't list even the logo", null, 'settings', 'homepagelogoset', false);

  section('events');
  await allowed('owner views', api(owner.token, 'GET', `/api/collections/events/records/${e1}`), true);
  await allowed('shared user views', api(shared.token, 'GET', `/api/collections/events/records/${e1}`), true);
  await allowed('admin views', api(admin.token, 'GET', `/api/collections/events/records/${e1}`), true);
  await allowed("stranger can't view", api(stranger.token, 'GET', `/api/collections/events/records/${e1}`), false);
  await sees("stranger doesn't list it", stranger.token, 'events', e1, false);
  await sees('stranger lists an org event', stranger.token, 'events', eOrg, true);
  await allowed('creates its own event', api(stranger.token, 'POST', '/api/collections/events/records', { name: 'Mine', userId: stranger.id }), true);
  await allowed("can't create one for someone else", api(stranger.token, 'POST', '/api/collections/events/records', { name: 'X', userId: owner.id }), false);
  await allowed('shared user dispatches', api(shared.token, 'PATCH', `/api/collections/events/records/${e1}`, { calls: [] }), true);
  for (const [field, value] of [['userId', shared.id], ['ended', true], ['legalHold', true], ['sharedWith', ['me@x.org']]])
    await allowed(`shared user can't change ${field}`, api(shared.token, 'PATCH', `/api/collections/events/records/${e1}`, { [field]: value }), false);
  await allowed("stranger can't update", api(stranger.token, 'PATCH', `/api/collections/events/records/${e1}`, { calls: [] }), false);
  // Several changes save in one batch (src/lib/services/pocketbase/commitWrites.ts).
  const batchSave = (who) => ({
    requests: [
      { method: 'PATCH', url: `/api/collections/events/records/${e1}`, body: { calls: [] } },
      { method: 'POST', url: '/api/collections/audit/records', body: { t: Date.now(), uid: who.id, actor: 'x', action: 'event.update', eventId: e1 } },
    ],
  });
  await allowed('shared user saves several changes in one batch', api(shared.token, 'POST', '/api/batch', batchSave(shared)), true);
  await allowed("stranger can't", api(stranger.token, 'POST', '/api/batch', batchSave(stranger)), false);
  await allowed("owner can't delete a held event", api(owner.token, 'DELETE', `/api/collections/events/records/${eHeld}`), false);
  await allowed("admin can't delete a held event", api(admin.token, 'DELETE', `/api/collections/events/records/${eHeld}`), false);
  await allowed("shared user can't delete", api(shared.token, 'DELETE', `/api/collections/events/records/${e1}`), false);
  await allowed('owner places a hold', api(owner.token, 'PATCH', `/api/collections/events/records/${e1}`, { legalHold: true }), true);
  await allowed('owner releases it', api(owner.token, 'PATCH', `/api/collections/events/records/${e1}`, { legalHold: false }), true);

  section('venues');
  await allowed('owner views', api(owner.token, 'GET', `/api/collections/venues/records/${v1}`), true);
  await allowed('shared user views', api(shared.token, 'GET', `/api/collections/venues/records/${v1}`), true);
  await allowed("stranger can't view", api(stranger.token, 'GET', `/api/collections/venues/records/${v1}`), false);
  await allowed("shared user can't edit", api(shared.token, 'PATCH', `/api/collections/venues/records/${v1}`, { name: 'x' }), false);

  section('sharing names exact addresses');
  // Each address is part of shared@x.org, which the event and venue are shared with.
  for (const email of ['red@x.org', 'hared@x.or', 'd@x.org']) {
    const part = await account('users', email, { role: 'dispatcher' });
    await allowed(`${email} can't view the event`, api(part.token, 'GET', `/api/collections/events/records/${e1}`), false);
    await sees(`${email} doesn't list it`, part.token, 'events', e1, false);
    await allowed(`${email} can't dispatch it`, api(part.token, 'PATCH', `/api/collections/events/records/${e1}`, { calls: [] }), false);
    await allowed(`${email} can't view the venue`, api(part.token, 'GET', `/api/collections/venues/records/${v1}`), false);
  }
  const second = await account('users', 'second@x.org');
  const eTwo = await event({ sharedWith: ['first@x.org', 'second@x.org', 'third@x.org'] });
  await allowed('anyone on a longer list views it', api(second.token, 'GET', `/api/collections/events/records/${eTwo}`), true);

  section('uploaded maps');
  const upload = async (who, method, path, name, ownerId) => {
    const form = new FormData();
    form.append('path', name);
    if (ownerId) form.append('owner', ownerId);
    form.append('file', new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')], { type: 'image/png' }), 'map.png');
    const r = await fetch(`${URL}/api/collections/_storage/records${path}`, { method, headers: who ? { Authorization: who.token } : {}, body: form });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  const rae = await account('users', 'rae@x.org', { role: 'responder' });
  const map = await upload(owner, 'POST', '', 'venue_maps/a.png', owner.id);
  await allowed('a dispatcher uploads one', Promise.resolve(map), true);
  await allowed("a dispatcher can't upload one as someone else", upload(stranger, 'POST', '', 'venue_maps/c.png', owner.id), false);
  await allowed("a responder can't upload one", upload(rae, 'POST', '', 'venue_maps/b.png', rae.id), false);
  await allowed("a responder can't replace one", upload(rae, 'PATCH', `/${map.json?.id}`, 'venue_maps/a.png'), false);
  await allowed("a responder can't delete one", api(rae.token, 'DELETE', `/api/collections/_storage/records/${map.json?.id}`), false);
  await allowed("someone else can't replace one", upload(stranger, 'PATCH', `/${map.json?.id}`, 'venue_maps/a.png'), false);
  await allowed("someone else can't delete one", api(stranger.token, 'DELETE', `/api/collections/_storage/records/${map.json?.id}`), false);
  await allowed('whoever uploaded it replaces it', upload(owner, 'PATCH', `/${map.json?.id}`, 'venue_maps/a.png'), true);

  section('users');
  await allowed("can't view another account", api(stranger.token, 'GET', `/api/collections/users/records/${owner.id}`), false);
  await allowed("can't make itself admin", api(stranger.token, 'PATCH', `/api/collections/users/records/${stranger.id}`, { isAdmin: true }), false);
  await allowed('signing up as admin is refused', api(null, 'POST', '/api/collections/users/records', { email: 'new@x.org', password: PASSWORD, passwordConfirm: PASSWORD, isAdmin: true }), false);

  section('roster');
  const r1 = await create('roster', { name: 'Jane Doe', licensure: 'EMT' });
  await sees('admin lists the roster', admin.token, 'roster', r1, true);
  await allowed('admin adds a person', api(admin.token, 'POST', '/api/collections/roster/records', { name: 'Sam Lee' }), true);
  await sees('a dispatcher lists it (See the whole roster is on)', owner.token, 'roster', r1, true);
  await sees("a responder doesn't list it", responder.token, 'roster', r1, false);
  await allowed("a responder can't view", api(responder.token, 'GET', `/api/collections/roster/records/${r1}`), false);
  await allowed("non-admin can't add", api(owner.token, 'POST', '/api/collections/roster/records', { name: 'X' }), false);
  const rOwn = await create('roster', { name: 'Rae Responder', email: 'responder@x.org' });
  await sees('a responder lists their own entry', responder.token, 'roster', rOwn, true);
  await allowed("a person can't edit their own entry", api(owner.token, 'PATCH', `/api/collections/roster/records/${rOwn}`, { name: 'x' }), false);
  const notes = await create('rosterNotes', { notes: 'Admins only' });
  await sees('admin lists notes', admin.token, 'rosterNotes', notes, true);
  await sees("non-admin doesn't list notes", owner.token, 'rosterNotes', notes, false);

  section('roles');
  const eResp = await event({ sharedWith: ['responder@x.org'] });
  await allowed("a responder can't view an event shared with them", api(responder.token, 'GET', `/api/collections/events/records/${eResp}`), false);
  await sees("a responder doesn't list an org event", responder.token, 'events', eOrg, false);
  await allowed("a responder can't start an event", api(responder.token, 'POST', '/api/collections/events/records', { name: 'R', userId: responder.id }), false);
  await allowed('a supervisor starts an event', api(supervisor.token, 'POST', '/api/collections/events/records', { name: 'S', userId: supervisor.id }), true);
  await sees('a supervisor lists an org event', supervisor.token, 'events', eOrg, true);
  await allowed("a responder can't make itself a dispatcher", api(responder.token, 'PATCH', `/api/collections/users/records/${responder.id}`, { role: 'dispatcher' }), false);
  await allowed('a responder still edits its own name', api(responder.token, 'PATCH', `/api/collections/users/records/${responder.id}`, { name: 'Rae' }), true);
  await allowed('signing up as a responder works', api(null, 'POST', '/api/collections/users/records', { email: 'r2@x.org', password: PASSWORD, passwordConfirm: PASSWORD, role: 'responder' }), true);
  await allowed('signing up without a role is refused', api(null, 'POST', '/api/collections/users/records', { email: 'r3@x.org', password: PASSWORD, passwordConfirm: PASSWORD }), false);
  await allowed('signing up as a dispatcher is refused', api(null, 'POST', '/api/collections/users/records', { email: 'r4@x.org', password: PASSWORD, passwordConfirm: PASSWORD, role: 'dispatcher' }), false);
  await allowed("a non-admin can't change role permissions", api(owner.token, 'PATCH', '/api/collections/settings/records/rolepermissions', { value: {} }), false);
  const perms = (await api(su, 'GET', '/api/collections/settings/records/rolepermissions')).json.value;
  const setPerms = (value) => api(admin.token, 'PATCH', '/api/collections/settings/records/rolepermissions', { value });
  await allowed('an admin turns off Start new events for dispatchers', setPerms({ ...perms, dispatcher: { ...perms.dispatcher, createEvents: false } }), true);
  await allowed("then a dispatcher can't start one", api(stranger.token, 'POST', '/api/collections/events/records', { name: 'D', userId: stranger.id }), false);
  await allowed('a supervisor still can', api(supervisor.token, 'POST', '/api/collections/events/records', { name: 'S2', userId: supervisor.id }), true);
  await setPerms({ ...perms, responder: { ...perms.responder, viewRoster: true, viewEvents: true } });
  await sees('with See the whole roster on, a responder lists it', responder.token, 'roster', r1, true);
  await allowed('with View events on, a responder views an event shared with them', api(responder.token, 'GET', `/api/collections/events/records/${eResp}`), true);
  await setPerms(perms);
  await allowed('an admin sets a role', api(admin.token, 'PATCH', `/api/collections/users/records/${responder.id}`, { role: 'supervisor' }), true);

  section('calendar');
  const day = await create('calendar', { eventId: 'e1', name: 'Game', day: '2026-12-01', status: 'scheduled' });
  await sees('anyone signed in lists it', stranger.token, 'calendar', day, true);
  await allowed('admin adds an entry', api(admin.token, 'POST', '/api/collections/calendar/records', { name: 'Final', day: '2026-12-02' }), true);
  await allowed("non-admin can't add", api(owner.token, 'POST', '/api/collections/calendar/records', { name: 'X' }), false);
  await allowed("non-admin can't edit", api(owner.token, 'PATCH', `/api/collections/calendar/records/${day}`, { name: 'x' }), false);

  section('settings');
  await sees('signed-in account lists settings', stranger.token, 'settings', (await api(su, 'GET', '/api/collections/settings/records')).json.items[0].id, true);
  await allowed("non-admin can't write", api(owner.token, 'POST', '/api/collections/settings/records', { key: 'records', value: { deleteEndedAfterDays: 1 } }), false);
  await allowed('admin writes', api(admin.token, 'POST', '/api/collections/settings/records', { id: 'recordretention', key: 'records', value: { deleteEndedAfterDays: 30 } }), true);

  section('audit log');
  await allowed('writes a row as itself', api(stranger.token, 'POST', '/api/collections/audit/records', { t: Date.now(), uid: stranger.id, actor: 'x', action: 'auth.signIn' }), true);
  await allowed("can't write a row as someone else", api(stranger.token, 'POST', '/api/collections/audit/records', { t: Date.now(), uid: owner.id, actor: 'x', action: 'auth.signIn' }), false);
  await sees('admin lists any row', admin.token, 'audit', auditOther, true);
  await sees("event owner lists its event's rows", owner.token, 'audit', auditE1, true);
  await sees("event owner doesn't list other rows", owner.token, 'audit', auditOther, false);
  await sees("shared user doesn't list the event's rows", shared.token, 'audit', auditE1, false);
  await allowed("admin can't edit a row", api(admin.token, 'PATCH', `/api/collections/audit/records/${auditE1}`, { action: 'x' }), false);
  await allowed("admin can't delete a row", api(admin.token, 'DELETE', `/api/collections/audit/records/${auditE1}`), false);

} catch (err) {
  console.error(err);
  bad++;
}
console.log(`${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
