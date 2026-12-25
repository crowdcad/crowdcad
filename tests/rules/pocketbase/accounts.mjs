// Accounts on a real PocketBase: whose email address counts, new passwords, the limit on guesses, signing out
// everywhere and Settings > Email (pb_hooks/passwords.pb.js, email.pb.js). Run it with npm run test:pocketbase.
import net from 'node:net';

const URL = process.env.PB_URL;
const PASSWORD = 'gravel-moss-kettle';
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
async function api(token, method, path, body, from) {
  const headers = { 'Content-Type': 'application/json', ...(token ? { Authorization: token } : {}), ...(from ? { 'X-Forwarded-For': from } : {}) };
  const r = await fetch(`${URL}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
}
const USERS = '/api/collections/users/records';
const signIn = (email, password = PASSWORD, from) => api(null, 'POST', '/api/collections/users/auth-with-password', { identity: email, password }, from);
const su = (await api(null, 'POST', '/api/collections/_superusers/auth-with-password', { identity: process.env.PB_ADMIN_EMAIL, password: process.env.PB_ADMIN_PASSWORD })).json.token;
const make = async (email, extra = {}) => {
  const id = (await api(su, 'POST', USERS, { email, password: PASSWORD, passwordConfirm: PASSWORD, ...extra })).json.id;
  return { id, token: (await signIn(email)).json.token };
};

const owner = await make('owner@acc.test', { verified: true });
const boss = await make('boss@acc.test', { verified: true, isAdmin: true });

section("what's shared by address needs an address known to be theirs");
const event = (await api(su, 'POST', '/api/collections/events/records', { name: 'Game', userId: owner.id, sharedWith: ['new@acc.test', 'old@acc.test'] })).json.id;
const reads = async (who) => (await api(who.token, 'GET', `/api/collections/events/records/${event}`)).status;
const signUp = (email, extra = {}, password = PASSWORD) => api(null, 'POST', USERS, { email, password, passwordConfirm: password, role: 'responder', ...extra });
expect("a sign-up can't approve itself", (await signUp('new@acc.test', { approvedEmail: 'new@acc.test' })).status, 400);
expect("a sign-up can't say it's from before", (await signUp('new@acc.test', { approvedEmail: 'before' })).status, 400);
const made = await signUp('new@acc.test');
expect('signs up', made.status, 200);
const fresh = { id: made.json.id, token: (await signIn('new@acc.test')).json.token };
// An admin gave it a role, without looking at the address.
await api(su, 'PATCH', `${USERS}/${fresh.id}`, { role: 'dispatcher' });
expect('an unconfirmed address opens nothing', await reads(fresh), 404);
expect('nor lists it', (await api(fresh.token, 'GET', `/api/collections/events/records?filter=${encodeURIComponent(`id="${event}"`)}`)).json.totalItems, 0);
expect("can't approve itself later", (await api(fresh.token, 'PATCH', `${USERS}/${fresh.id}`, { approvedEmail: 'new@acc.test' })).status, 404);
expect("can't mark itself confirmed", (await api(fresh.token, 'PATCH', `${USERS}/${fresh.id}`, { verified: true })).json?.verified ?? false, false);
expect('an approval for another address is no use', (await api(boss.token, 'PATCH', `${USERS}/${fresh.id}`, { approvedEmail: 'else@acc.test' })).status, 200);
expect('still nothing', await reads(fresh), 404);
expect('an admin approves', (await api(boss.token, 'PATCH', `${USERS}/${fresh.id}`, { approvedEmail: 'new@acc.test' })).status, 200);
expect('now it opens', await reads(fresh), 200);
await api(boss.token, 'PATCH', `${USERS}/${fresh.id}`, { approvedEmail: '' });
expect('an admin takes it back', await reads(fresh), 404);
await api(su, 'PATCH', `${USERS}/${fresh.id}`, { verified: true });
expect('a confirmed address opens it', await reads(fresh), 200);
const old = await make('old@acc.test', { approvedEmail: 'before', role: 'dispatcher' });
expect('an account from before keeps what it had', await reads(old), 200);

section('new passwords');
expect('too short', (await signUp('p1@acc.test', {}, 'Ab3$efgh')).status, 400);
expect('too common', [(await signUp('p1@acc.test', {}, 'Password2026!')).status, /guess/.test((await signUp('p1@acc.test', {}, 'Password2026!')).json.message)], [400, true]);
const change = (body) => api(old.token, 'POST', '/api/crowdcad/two-step/password', body);
expect('changing to a weak one', (await change({ password: PASSWORD, newPassword: 'Password2026!' })).json.code, 'two-step/weak-password');
expect('around the app too', (await api(old.token, 'PATCH', `${USERS}/${old.id}`, { oldPassword: PASSWORD, password: 'short-one', passwordConfirm: 'short-one' })).status, 400);

section('guessing');
const ANA = '203.0.113.5', EVE = '203.0.113.66';
await api(su, 'PATCH', '/api/settings', { trustedProxy: { headers: ['X-Forwarded-For'], useLeftmostIP: false } });
for (let i = 0; i < 9; i++) await signIn('owner@acc.test', `nope-${i}`, ANA);
expect('nine wrong, then right', (await signIn('owner@acc.test', PASSWORD, ANA)).status, 200);
const together = await Promise.all(Array.from({ length: 25 }, (_, i) => signIn('owner@acc.test', `nope-${i}`, EVE)));
expect('25 at once: ten looked at', together.filter((r) => r.status === 400).length, 10);
const held = await signIn('owner@acc.test', PASSWORD, EVE);
expect('then even the right one waits', [held.status, /Wait 5 minutes/.test(held.json.message)], [429, true]);
expect('somebody else elsewhere is not locked out', (await signIn('owner@acc.test', PASSWORD, ANA)).status, 200);
expect('a made-up address on the left is not believed', (await signIn('owner@acc.test', PASSWORD, `198.51.100.1, ${EVE}`)).status, 429);
for (let i = 0; i < 10; i++) await signIn('ghost@acc.test', `nope-${i}`, EVE);
expect("an account that doesn't exist answers the same", (await signIn('ghost@acc.test', 'x', EVE)).status, 429);
expect('recorded once', (await api(su, 'GET', `/api/collections/audit/records?filter=${encodeURIComponent('action="auth.passwordLock"')}`)).json.items.map((r) => r.target), ['owner@acc.test']);
for (let i = 0; i < 10; i++) await api(boss.token, 'POST', '/api/crowdcad/email/off', { password: `nope-${i}` }, EVE);
expect('confirming with a password counts too', (await api(boss.token, 'POST', '/api/crowdcad/email/off', { password: PASSWORD }, EVE)).json.code, 'two-step/password-locked');

section('signing out everywhere');
const other = (await signIn('owner@acc.test', PASSWORD, ANA)).json.token;
const still = async (token) => (await api(token, 'POST', '/api/collections/users/auth-refresh')).status;
expect('signed out: refused', (await api(null, 'POST', '/api/crowdcad/two-step/sign-out-everywhere')).status, 401);
expect('works before', await still(other), 200);
expect('ends', (await api(owner.token, 'POST', '/api/crowdcad/two-step/sign-out-everywhere')).status, 200);
expect('every session', [await still(other), await still(owner.token)], [401, 401]);

section('Settings > Email');
const mails = [];
const sink = net.createServer((s) => {
  let data = false, text = '';
  s.on('error', () => {});
  s.write('220 sink ESMTP\r\n');
  s.on('data', (d) => {
    for (const line of d.toString().split('\r\n')) {
      if (data) {
        if (line === '.') {
          data = false;
          mails.push(text.replace(/=\n/g, '').replace(/=3D/g, '='));
          text = '';
          s.write('250 ok\r\n');
        } else text += `${line}\n`;
      } else if (/^(EHLO|HELO)/i.test(line)) s.write('250-sink\r\n250 AUTH PLAIN\r\n');
      else if (/^AUTH/i.test(line)) s.write(Buffer.from(line.split(' ')[2] ?? '', 'base64').toString().endsWith('\0right-key') ? '235 ok\r\n' : '535 5.7.8 Username and password not accepted\r\n');
      else if (/^DATA/i.test(line)) {
        data = true;
        s.write('354 go\r\n');
      } else if (/^QUIT/i.test(line)) s.end('221 bye\r\n');
      else if (line) s.write('250 ok\r\n');
    }
  });
});
await new Promise((done) => sink.listen(0, '127.0.0.1', done));
const EMAIL = '/api/crowdcad/email';
const good = { password: PASSWORD, host: '127.0.0.1', port: sink.address().port, username: 'cad', smtpPassword: 'right-key', senderName: 'Harbor EMS', senderAddress: 'cad@acc.test', appUrl: 'https://cad.acc.test/' };
const save = (changes) => api(boss.token, 'POST', EMAIL, { ...good, ...changes }, ANA);
expect('admins only', [(await api(null, 'GET', EMAIL)).status, (await api(fresh.token, 'GET', EMAIL)).status, (await api(fresh.token, 'POST', EMAIL, good)).status], [401, 403, 403]);
expect("needs the admin's password", (await save({ password: 'nope' })).json.code, 'two-step/wrong-password');
expect('off at first', (await api(boss.token, 'GET', EMAIL)).json.enabled, false);
expect('no other ports on the network', (await save({ host: '10.0.0.5', port: 5432 })).json.code, 'email/invalid');
expect('a link address with a path', (await save({ appUrl: 'https://x.test/evil?' })).json.code, 'email/invalid');
let r = await save({ smtpPassword: 'wrong-key' });
expect('a refused password', [r.json.code, /not accepted/.test(r.json.message)], ['email/not-sent', true]);
console.log('     ', r.json.message);
r = await save({ port: 1 });
expect('no answer', r.json.code, 'email/not-sent');
console.log('     ', r.json.message);
expect('saved nothing', (await api(boss.token, 'GET', EMAIL)).json.enabled, false);
r = await save({});
expect('a good one', [r.status, r.json?.enabled, r.json?.hasPassword === true, r.json?.appUrl], [200, true, true, 'https://cad.acc.test']);
expect('never says the key', JSON.stringify(r.json).includes('right-key'), false);
expect('the test arrived', [mails.length, /To:.*boss@acc\.test/.test(mails[0]), /From:.*Harbor EMS.*cad@acc\.test/.test(mails[0])], [1, true, true]);
expect('again with the saved key', (await save({ smtpPassword: '' })).status, 200);
expect("the saved key doesn't go to another server", (await save({ smtpPassword: '', host: 'localhost' })).json.code, 'email/invalid');
expect('the app knows', (await api(null, 'GET', '/api/crowdcad/two-step')).json.email, true);
mails.length = 0;
const late = await make('late@acc.test');
await api(null, 'POST', '/api/collections/users/request-verification', { email: 'late@acc.test' });
await api(null, 'POST', '/api/collections/users/request-password-reset', { email: 'late@acc.test' });
for (let i = 0; i < 50 && mails.length < 2; i++) await new Promise((done) => setTimeout(done, 100));
const linkTo = (page) => mails.join('\n').match(new RegExp(`https://cad\\.acc\\.test/${page}#token=([\\w.-]+)`))?.[1];
expect("emails link to the app's own pages", [!!linkTo('verify-email'), !!linkTo('reset-password'), mails.join('').includes('/_/')], [true, true, false]);
expect('the link confirms the address', (await api(null, 'POST', '/api/collections/users/confirm-verification', { token: linkTo('verify-email') })).status, 204);
expect('and it shows', (await api(su, 'GET', `${USERS}/${late.id}`)).json.verified, true);
const reset = (password) => api(null, 'POST', '/api/collections/users/confirm-password-reset', { token: linkTo('reset-password'), password, passwordConfirm: password });
expect('a reset follows the password rule', (await reset('Password2026!')).status, 400);
expect('and takes a good one', (await reset('tidy lamp orbit seven')).status, 204);
expect('off again', (await api(boss.token, 'POST', `${EMAIL}/off`, { password: PASSWORD }, ANA)).json, { ...(await api(boss.token, 'GET', EMAIL)).json, enabled: false, hasPassword: false });
sink.close();

console.log(`\n${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
