// The access cases both backends share (shared/cases.mjs), against firestore.rules. Run: npm run test:rules
import { ACCOUNTS, CASES, RECORDS, fill, label } from './shared/cases.mjs';
import { call, done, expect, fields, seed, token, wipe } from './lib.mjs';

const email = (who) => `${who}@parity.test`;
const ids = Object.fromEntries(Object.keys(ACCOUNTS).map((who) => [who, `parity-${who}`]));
const tokens = { signedOut: null, ...Object.fromEntries(Object.keys(ids).map((who) => [who, token(ids[who], email(who), false, ACCOUNTS[who].verified !== false)])) };

// No second step, and every role with its default permissions.
await wipe('settings/securitysetting');
await wipe('settings/rolepermissions');
// `approvedEmail` '' as every new account starts: a record without the field is from before addresses were checked.
for (const [who, { isAdmin = false, role }] of Object.entries(ACCOUNTS)) {
  await seed(`users/${ids[who]}`, { email: email(who), approvedEmail: '', isAdmin, ...(role ? { role } : {}) });
}

let n = 0;
for (const c of CASES) {
  const [collection, base] = RECORDS[c.record];
  const path = `${collection}/parity${n++}`;
  const auth = tokens[c.who];
  const change = fill(c.data, ids, c.who);
  if (c.op === 'create') {
    // By id, as the Firebase SDK always does.
    expect(label(c), await call(auth, 'PATCH', path, fields({ ...fill(base, ids), ...change })), c.allowed);
    await wipe(path);
    continue;
  }
  const made = await seed(path, fill(base, ids));
  if (made !== 200) throw new Error(`Couldn't make ${path}: ${made}`);
  if (c.op === 'read') expect(label(c), await call(auth, 'GET', path), c.allowed);
  else if (c.op === 'delete') expect(label(c), await call(auth, 'DELETE', path), c.allowed);
  else expect(label(c), await call(auth, 'PATCH', `${path}?${Object.keys(change).map((f) => `updateMask.fieldPaths=${f}`).join('&')}`, fields(change)), c.allowed);
  await wipe(path);
}
done();
