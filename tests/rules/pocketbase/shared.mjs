// The access cases both backends share (../shared/cases.mjs), against the rules scripts/setup-pocketbase.js applies.
// Needs a PocketBase that script has just set up: npm run test:pocketbase.
import { ACCOUNTS, CASES, RECORDS, fill, label } from '../shared/cases.mjs';

const URL = process.env.PB_URL;
const PASSWORD = 'Parity-rules-2026!';
if (!URL || !process.env.PB_ADMIN_EMAIL || !process.env.PB_ADMIN_PASSWORD) {
  console.error('Run through scripts/scratch-pocketbase.mjs (npm run test:pocketbase): it needs a fresh, set-up PocketBase.');
  process.exit(2);
}

async function api(token, method, path, body) {
  const headers = { 'Content-Type': 'application/json', ...(token ? { Authorization: token } : {}) };
  const res = await fetch(`${URL}/api/collections/${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { ok: res.ok, status: res.status, json: await res.json().catch(() => null) };
}
async function must(request) {
  const res = await request;
  if (!res.ok) throw new Error(`Setup failed: ${res.status} ${JSON.stringify(res.json)}`);
  return res.json;
}

const signIn = async (collection, identity, password) => (await must(api(null, 'POST', `${collection}/auth-with-password`, { identity, password }))).token;
const su = await signIn('_superusers', process.env.PB_ADMIN_EMAIL, process.env.PB_ADMIN_PASSWORD);

const ids = {};
const tokens = { signedOut: null };
for (const [who, extra] of Object.entries(ACCOUNTS)) {
  const email = `${who}@parity.test`;
  ids[who] = (await must(api(su, 'POST', 'users/records', { email, password: PASSWORD, passwordConfirm: PASSWORD, verified: true, ...extra }))).id;
  tokens[who] = await signIn('users', email, PASSWORD);
}

let bad = 0;
for (const c of CASES) {
  const [collection, base] = RECORDS[c.record];
  const change = fill(c.data, ids, c.who);
  const token = tokens[c.who];
  let res;
  let made;
  if (c.op === 'create') {
    res = await api(token, 'POST', `${collection}/records`, { ...fill(base, ids), ...change });
    made = res.json?.id;
  } else {
    made = (await must(api(su, 'POST', `${collection}/records`, fill(base, ids)))).id;
    res = await api(token, { read: 'GET', update: 'PATCH', delete: 'DELETE' }[c.op], `${collection}/records/${made}`, c.op === 'update' ? change : undefined);
  }
  // A refusal has to be the rules', not a broken request (a missing field, a server error).
  const refused = [400, 403, 404].includes(res.status) && !Object.keys(res.json?.data ?? {}).length;
  const ok = c.allowed ? res.ok : refused;
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label(c)}: ${res.status}`);
  if (made) await api(su, 'DELETE', `${collection}/records/${made}`);
}
console.log(`${CASES.length - bad}/${CASES.length} passed`);
process.exit(bad ? 1 : 0);
