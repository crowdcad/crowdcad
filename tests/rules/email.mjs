// What's shared by address opens only for an address known to be the person's own: confirmed by email, approved by an
// admin, or an account from before that was checked (emailTrusted in firestore.rules). Run: npm run test:rules
import { call, done, expect, fields, query, section, seed, token, wipe } from './lib.mjs';

const patch = (path, data) => [`${path}?${Object.keys(data).map((f) => `updateMask.fieldPaths=${f}`).join('&')}`, fields(data)];
const update = (auth, path, data) => call(auth, 'PATCH', ...patch(path, data));

const admin = token('em-admin', 'boss@em.test');
/** An account with an address nobody confirmed; `now` when it changed its address since. */
const unconfirmed = (uid, now) => token(uid, now ?? `${uid}@em.test`, false, false);
const confirmed = (uid) => token(uid, `${uid}@em.test`);

await wipe('settings/securitysetting');
await seed('users/em-admin', { isAdmin: true });
await seed('users/fresh', { email: 'fresh@em.test', role: 'dispatcher', approvedEmail: '' });
await seed('users/before', { email: 'before@em.test', role: 'dispatcher' });
await seed('users/bare', { role: 'dispatcher' });
await seed('events/em1', { userId: 'someone', name: 'Game', sharedWith: ['fresh@em.test', 'before@em.test', 'bare@em.test', 'nodoc@em.test', 'victim@em.test'] });
await seed('venues/em1', { userId: 'someone', name: 'Field', sharedWith: ['fresh@em.test', 'before@em.test'] });
await seed('roster/em1', { name: 'Fresh', email: 'fresh@em.test' });

section('an unconfirmed address');
expect("doesn't open a shared event", await call(unconfirmed('fresh'), 'GET', 'events/em1'), false);
expect('nor a shared venue', await call(unconfirmed('fresh'), 'GET', 'venues/em1'), false);
expect("nor list what's shared", await query(unconfirmed('fresh'), 'events', 'sharedWith', 'fresh@em.test', '', 'ARRAY_CONTAINS'), false);
expect('nor dispatch it', await update(unconfirmed('fresh'), 'events/em1', { calls: [] }), false);
await seed('users/fresh', { email: 'fresh@em.test', role: 'responder', approvedEmail: '' });
expect('nor show its roster entry', await call(unconfirmed('fresh'), 'GET', 'roster/em1'), false);
expect('confirmed, the roster entry shows', await call(confirmed('fresh'), 'GET', 'roster/em1'), true);
await seed('users/fresh', { email: 'fresh@em.test', role: 'dispatcher', approvedEmail: '' });
expect('confirmed, the event opens', await call(confirmed('fresh'), 'GET', 'events/em1'), true);
expect('and lists', await query(confirmed('fresh'), 'events', 'sharedWith', 'fresh@em.test', '', 'ARRAY_CONTAINS'), true);
expect('no record at all: closed', await call(unconfirmed('nodoc'), 'GET', 'events/em1'), false);

section('approval');
expect("can't approve itself", await update(unconfirmed('fresh'), 'users/fresh', { approvedEmail: 'fresh@em.test' }), false);
expect("can't say it's confirmed", await update(unconfirmed('fresh'), 'users/fresh', { emailVerified: true }), false);
expect('may say so once it is', await update(confirmed('fresh'), 'users/fresh', { email: 'fresh@em.test', emailVerified: true }), true);
expect('an admin approves', await update(admin, 'users/fresh', { approvedEmail: 'fresh@em.test' }), true);
expect('then it opens', await call(unconfirmed('fresh'), 'GET', 'events/em1'), true);
expect('not after changing to another address', await call(unconfirmed('fresh', 'victim@em.test'), 'GET', 'events/em1'), false);
expect('an admin takes it back', await update(admin, 'users/fresh', { approvedEmail: '' }), true);
expect('and it closes', await call(unconfirmed('fresh'), 'GET', 'events/em1'), false);

section('accounts from before');
expect('keep what they had', await call(unconfirmed('before'), 'GET', 'events/em1'), true);
expect('only at the address they had', await call(unconfirmed('before', 'victim@em.test'), 'GET', 'events/em1'), false);
expect("can't move the address on their record", await update(unconfirmed('before', 'victim@em.test'), 'users/before', { email: 'victim@em.test' }), false);
expect('even confirmed, not to an address that is not theirs', await update(confirmed('before'), 'users/before', { email: 'victim@em.test' }), false);
expect('still change the rest of it', await update(unconfirmed('before'), 'users/before', { displayName: 'Bea' }), true);
expect('with no address on the record: closed', await call(unconfirmed('bare'), 'GET', 'events/em1'), false);
expect("which they can't add", await update(unconfirmed('bare'), 'users/bare', { email: 'bare@em.test' }), false);

section('new records');
const create = (uid, extra) => call(unconfirmed(uid), 'PATCH', `users/${uid}`, fields({ email: `${uid}@em.test`, role: 'responder', ...extra }));
expect("can't pass for one from before", await create('sneak', {}), false);
expect("can't come approved", await create('sneak', { approvedEmail: 'sneak@em.test' }), false);
expect("can't come confirmed", await create('sneak', { approvedEmail: '', emailVerified: true }), false);
expect('start unchecked', await create('sneak', { approvedEmail: '' }), true);
expect('an account from before may delete its record', await call(unconfirmed('before'), 'DELETE', 'users/before'), true);
expect('and gets nothing back with a new one', (await create('before', { approvedEmail: '' })) === 200 ? await call(unconfirmed('before'), 'GET', 'events/em1') : 200, false);

for (const path of ['events/em1', 'venues/em1', 'roster/em1', 'users/em-admin', 'users/fresh', 'users/before', 'users/bare', 'users/sneak']) await wipe(path);
done();
