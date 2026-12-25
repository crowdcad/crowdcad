// Two-step sign-in with an authenticator app (pb_hooks/two-step.pb.js) against a real PocketBase: who is asked, what
// a code can and can't do, recovery codes and the admin resets. Run it with npm run test:pocketbase.
import { createRequire } from 'node:module';

const { codeAt } = createRequire(import.meta.url)('../../../pb_hooks/two-step/totp.js');

const URL = process.env.PB_URL;
const PASSWORD = 'Passw0rd!rules';
if (!URL || !process.env.PB_ADMIN_EMAIL) {
  console.error('Run through scripts/scratch-pocketbase.mjs (npm run test:pocketbase): it needs a fresh, set-up PocketBase.');
  process.exit(2);
}

let n = 0, bad = 0;
const expect = (label, got, want) => {
  n++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: ${JSON.stringify(got)}${ok ? '' : `, wanted ${JSON.stringify(want)}`}`);
};
const section = (title) => console.log(`-- ${title}`);

async function api(token, method, path, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = token;
  const r = await fetch(`${URL}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
}
const two = (path, body, token = null) => api(token, 'POST', `/api/crowdcad/two-step${path}`, body);
const password = (email, pass = PASSWORD) => api(null, 'POST', '/api/collections/users/auth-with-password', { identity: email, password: pass });

const su = (await api(null, 'POST', '/api/collections/_superusers/auth-with-password', { identity: process.env.PB_ADMIN_EMAIL, password: process.env.PB_ADMIN_PASSWORD })).json.token;
const records = '/api/collections/twoStep/records';
const setPolicy = (mfa) => api(su, 'PATCH', '/api/collections/settings/records/securitysetting', { value: { idleLockMinutes: 0, mfa } });
const account = async (email, extra = {}) =>
  (await api(su, 'POST', '/api/collections/users/records', { email, password: PASSWORD, passwordConfirm: PASSWORD, verified: true, ...extra })).json.id;
/** Lets the current code be used again, instead of waiting 30 seconds for the next one, and clears any wait. */
const fresh = (id) => api(su, 'PATCH', `${records}/${id}`, { lastStep: 0, failures: 0, lockedUntil: 0 });
const now = (secret, ahead = 0) => codeAt(secret, Math.floor(Date.now() / 30000) + ahead);
const wrong = (secret) => String((Number(now(secret)) + 1234) % 1000000).padStart(6, '0');

const ann = await account('ann@x.org');
const boss = await account('boss@x.org', { isAdmin: true });
const cat = await account('cat@x.org');

section('off by default');
expect('server has authenticator apps', (await api(null, 'GET', '/api/crowdcad/two-step')).json, { available: true, email: false });
let r = await password('ann@x.org');
expect('password alone signs in', [r.status, !!r.json.token], [200, true]);
const annToken = r.json.token;
const annTicket = r.json.meta?.ticket;

section('setting one up while signed in');
expect('needs a session', (await two('/setup', { ticket: annTicket })).status, 401);
expect('needs the password just confirmed', (await two('/setup', {}, annToken)).json.code, 'two-step/confirm-again');
expect("not someone else's", (await two('/setup', { ticket: (await password('cat@x.org')).json.meta.ticket }, annToken)).json.code, 'two-step/confirm-again');
let setup = (await two('/setup', { ticket: annTicket }, annToken)).json;
expect('gives a key', setup.secret?.length, 32);
expect('an unfinished setup asks for nothing', (await password('ann@x.org')).status, 200);
expect('wrong first code', (await two('/setup/finish', { code: wrong(setup.secret) }, annToken)).json.code, 'two-step/wrong-code');
const firstCode = now(setup.secret);
r = await two('/setup/finish', { code: firstCode }, annToken);
expect('right first code gives 10 recovery codes', r.json.recoveryCodes?.length, 10);
const recovery = r.json.recoveryCodes;
expect('a second setup is refused', (await two('/setup', { ticket: annTicket }, annToken)).json.code, 'two-step/already-on');
expect('status', (await api(annToken, 'GET', '/api/crowdcad/two-step/status')).json, { enrolled: true, recoveryCodesLeft: 10 });

section('signing in with it, though nobody requires it');
r = await password('ann@x.org');
expect('password alone gives no session or ticket', [r.status, !!r.json.token, !!r.json.meta, !!r.json.mfaId], [401, false, false, true]);
let mfaId = r.json.mfaId;
expect('the app is asked for', (await two('/challenge', { mfaId })).json, { enrolled: true });
expect('the setup code is used up', (await two('/verify', { mfaId, code: firstCode })).json.code, 'two-step/wrong-code');
await fresh(ann);
expect('setup by password alone is refused', (await two('/setup', { mfaId })).json.code, 'two-step/already-on');
r = await two('/verify', { mfaId, code: now(setup.secret) });
expect('password and code sign in', [r.status, !!r.json.token, r.json.record?.id], [200, true, ann]);
const session = r.json.token;
const ticket = r.json.meta?.ticket;
expect('the session works', (await api(session, 'GET', `/api/collections/users/records/${ann}`)).status, 200);
expect('the session renews', (await api(session, 'POST', '/api/collections/users/auth-refresh')).status, 200);
await fresh(ann);
expect('the same sign-in only completes once', (await two('/verify', { mfaId, code: now(setup.secret) })).json.code, 'two-step/expired');
expect('a code with no password step', (await two('/verify', { mfaId: 'aaaaaaaaaaaaaaa', code: now(setup.secret) })).json.code, 'two-step/expired');
expect('a code with an empty password step', (await two('/verify', { code: now(setup.secret) })).json.code, 'two-step/expired');

section('one code, sent many times at once');
const tries = await Promise.all([1, 2, 3, 4].map(() => password('ann@x.org')));
await fresh(ann);
const same = now(setup.secret);
const results = await Promise.all(tries.map((t) => two('/verify', { mfaId: t.json.mfaId, code: same })));
expect('works once', results.filter((x) => x.status === 200).length, 1);

section('emailed codes cannot stand in for the app');
const otpId = 'otp000000000001';
await api(su, 'POST', '/api/collections/_otps/records', { id: otpId, collectionRef: (await api(su, 'GET', '/api/collections/users')).json.id, recordRef: ann, password: '123456' });
r = await api(null, 'POST', '/api/collections/users/auth-with-otp', { otpId, password: '123456' });
expect('emailed code first', [r.status, !!r.json.token, !!r.json.mfaId], [403, false, false]);
mfaId = (await password('ann@x.org')).json.mfaId;
r = await api(null, 'POST', '/api/collections/users/auth-with-otp', { otpId, password: '123456', mfaId });
expect('emailed code after the password', !!r.json.token, false);

section('guessing');
await fresh(ann);
for (let i = 0; i < 5; i++) r = await two('/verify', { mfaId, code: wrong(setup.secret) });
expect('fifth wrong code', r.json.code, 'two-step/wrong-code');
expect('then even the right one waits', (await two('/verify', { mfaId, code: now(setup.secret) })).json.code, 'two-step/locked');
expect('and so does a recovery code', (await two('/verify', { mfaId, code: recovery[0] })).json.code, 'two-step/locked');
const waits = [];
for (const failures of [4, 9, 14, 19, 24]) {
  await api(su, 'PATCH', `${records}/${ann}`, { failures, lockedUntil: 0 });
  await two('/verify', { mfaId, code: wrong(setup.secret) });
  waits.push(Math.round(((await api(su, 'GET', `${records}/${ann}`)).json.lockedUntil - Date.now()) / 60000));
}
expect('each wait doubles, up to an hour', waits, [5, 10, 20, 40, 60]);
await fresh(ann);

section('recovery codes');
r = await two('/verify', { mfaId, code: recovery[0] });
expect('signs in', [r.status, !!r.json.token], [200, true]);
mfaId = (await password('ann@x.org')).json.mfaId;
expect('works once', (await two('/verify', { mfaId, code: recovery[0] })).json.code, 'two-step/wrong-code');
expect('9 left', (await api(session, 'GET', '/api/crowdcad/two-step/status')).json.recoveryCodesLeft, 9);
expect('new ones need the password and a code', (await two('/recovery-codes', { ticket: annTicket }, session)).json.code, 'two-step/confirm-again');
r = await two('/recovery-codes', { ticket }, session);
expect('new ones', r.json.recoveryCodes?.length, 10);
expect('replace the old ones', (await two('/verify', { mfaId, code: recovery[1] })).json.code, 'two-step/wrong-code');

section('what is stored');
expect('nobody but a superuser reads it', [(await api(session, 'GET', `${records}/${ann}`)).status, (await api(session, 'GET', records)).status], [403, 403]);
const stored = JSON.stringify((await api(su, 'GET', `${records}/${ann}`)).json);
expect('no readable key or recovery code', [stored.includes(setup.secret), stored.includes(r.json.recoveryCodes[0].replace('-', ''))], [false, false]);

section('required for everyone');
await setPolicy('everyone');
r = await password('cat@x.org');
expect('password alone gives no session', [r.status, !!r.json.token], [401, false]);
mfaId = r.json.mfaId;
expect('nothing set up yet', (await two('/challenge', { mfaId })).json, { enrolled: false });
const catSetup = (await two('/setup', { mfaId })).json;
r = await two('/setup/finish', { mfaId, code: now(catSetup.secret) });
expect('setting up finishes the sign-in', [r.status, !!r.json.token, r.json.meta?.recoveryCodes?.length], [200, true, 10]);
const catToken = r.json.token;

section('removing it');
await setPolicy('off');
expect('the password is not enough', (await two('/remove', { ticket: annTicket }, session)).json.code, 'two-step/confirm-again');
expect('password and code', (await two('/remove', { ticket }, session)).status, 200);
expect('then the password signs in alone', (await password('ann@x.org')).status, 200);

section('admin resets');
const bossToken = (await password('boss@x.org')).json.token;
const emailOf = async (token, id) => (await api(token, 'GET', `/api/collections/users/records/${id}`)).json?.email;
expect('an admin sees whose account it is', await emailOf(bossToken, cat), 'cat@x.org');
expect('other members do not', await emailOf(catToken, boss), undefined);
for (const path of ['/admin/reset', '/admin/password-link']) {
  expect(`${path}: signed out`, (await two(path, { password: PASSWORD, userId: cat })).status, 401);
  expect(`${path}: not an admin`, (await two(path, { password: PASSWORD, userId: boss }, catToken)).json.code, 'two-step/not-admin');
  expect(`${path}: needs the admin's password`, (await two(path, { password: 'nope', userId: cat }, bossToken)).json.code, 'two-step/wrong-password');
}
await setPolicy('admins');
expect('an admin who skipped the requirement', (await two('/admin/reset', { password: PASSWORD, userId: cat }, bossToken)).json.code, 'two-step/admin-needs-setup');
await setPolicy('off');

r = await two('/admin/password-link', { password: PASSWORD, userId: cat }, bossToken);
expect('a reset link', [r.status, !!r.json.token, r.json.minutes], [200, true, 30]);
const reset = (pass) => api(null, 'POST', '/api/collections/users/confirm-password-reset', { token: r.json.token, password: pass, passwordConfirm: pass });
expect('sets the password', (await reset('Tidy-lamp-orbit7')).status, 204);
expect('works once', (await reset('Another-kettle-9')).status, 400);
let after = await password('cat@x.org', 'Tidy-lamp-orbit7');
expect('and still asks for the app', [after.status, !!after.json.mfaId], [401, true]);

mfaId = after.json.mfaId;
await fresh(cat);
const catSession = (await two('/verify', { mfaId, code: now(catSetup.secret) })).json.token;
expect('reset the app', (await two('/admin/reset', { password: PASSWORD, userId: cat }, bossToken)).status, 200);
expect('signs them out', (await api(catSession, 'GET', '/api/crowdcad/two-step/status')).status, 401);
expect('the password signs in alone again', (await password('cat@x.org', 'Tidy-lamp-orbit7')).status, 200);
// Other suites leave rows too; these are this one's people.
const mine = ['ann@x.org', 'boss@x.org', 'cat@x.org'];
const actions = (await api(su, 'GET', '/api/collections/audit/records?perPage=200')).json.items.filter((x) => mine.includes(x.actor)).map((x) => x.action).sort();
expect('audit rows', actions, ['admin.passwordLink', 'admin.resetTwoStep', 'auth.recoveryCode']);

section('a key that cannot be read');
const again = (await password('ann@x.org')).json;
setup = (await two('/setup', { ticket: again.meta.ticket }, again.token)).json;
await two('/setup/finish', { code: now(setup.secret) }, again.token);
await api(su, 'PATCH', `${records}/${ann}`, { secret: 'garbage', lastStep: 0 });
mfaId = (await password('ann@x.org')).json.mfaId;
expect('says so', (await two('/verify', { mfaId, code: now(setup.secret) })).json.code, 'two-step/unreadable');

section('deleting the account');
await api(su, 'DELETE', `/api/collections/users/records/${ann}`);
expect('deletes its key', (await api(su, 'GET', `${records}/${ann}`)).status, 404);

console.log(`${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
