/**
 * Passwords on the PocketBase server: guessing is slowed down (passwords/limit.js) and new ones follow the app's rule
 * (passwords/rule.js), whatever sent them. Scripts signed in as the superuser may set any password.
 */

// Every account, the superuser included.
onRecordAuthWithPasswordRequest((e) => {
  const limit = require(`${__hooks}/passwords/limit.js`);
  const collection = e.collection.name;
  // An account's own address, so different ways to write it count together.
  const account = `${collection}:${e.record ? e.record.id : e.identity}`;
  const { minutes, last } = limit.start(e, account);
  if (minutes) throw new TooManyRequestsError(limit.message(minutes));
  if (e.record && e.record.validatePassword(e.password)) limit.clear(e, account);
  else if (last && collection === 'users' && e.record) {
    const lib = require(`${__hooks}/two-step/lib.js`);
    try {
      lib.audit($app, e.record, 'auth.passwordLock', e.record.email(), `10 wrong passwords from ${e.realIP()}`);
    } catch (err) {
      console.log('Could not record a password lock', err);
    }
  }
  e.next();
});

onRecordCreateRequest((e) => {
  const { passwordProblem } = require(`${__hooks}/passwords/rule.js`);
  const password = (e.requestInfo().body || {}).password;
  const wrong = password === undefined || e.hasSuperuserAuth() ? null : passwordProblem(password);
  if (wrong) throw new BadRequestError(wrong);
  e.next();
}, 'users');

onRecordUpdateRequest((e) => {
  const { passwordProblem } = require(`${__hooks}/passwords/rule.js`);
  const password = (e.requestInfo().body || {}).password;
  const wrong = password === undefined || e.hasSuperuserAuth() ? null : passwordProblem(password);
  if (wrong) throw new BadRequestError(wrong);
  e.next();
}, 'users');

onRecordConfirmPasswordResetRequest((e) => {
  const { passwordProblem } = require(`${__hooks}/passwords/rule.js`);
  const wrong = passwordProblem((e.requestInfo().body || {}).password);
  if (wrong) throw new BadRequestError(wrong);
  e.next();
}, 'users');
