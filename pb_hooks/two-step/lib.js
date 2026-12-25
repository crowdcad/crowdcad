/**
 * Two-step sign-in with an authenticator app, for the routes in ../two-step.pb.js. One `twoStep` record per account
 * (same id as the account, superusers only: scripts/pocketbase-two-step.js) holds the encrypted key, hashed recovery
 * codes and the wrong-code count.
 */
const totp = require(`${__hooks}/two-step/totp.js`);

const COLLECTION = 'twoStep';
const ISSUER = 'CrowdCAD';
const RECOVERY_CODES = 10;
const SETUP_MINUTES = 15;
const TRIES = 5;
const MAX_LOCK_MINUTES = 60;
const TICKET_SECONDS = 300;

/** An answer the app can explain: `code` is looked up in src/lib/authMessages.ts. */
function refuse(status, code, message) {
  const err = new Error(message);
  err.twoStep = { status, code, message };
  return err;
}

/** Runs a route, turning refuse() into its JSON answer. Anything else is PocketBase's to report. */
function answer(e, fn) {
  try {
    return fn();
  } catch (err) {
    if (err && err.twoStep) return e.json(err.twoStep.status, err.twoStep);
    throw err;
  }
}

/** False until scripts/setup-pocketbase.js has made the collection; the app then falls back to emailed codes. */
function ready() {
  try {
    $app.findCachedCollectionByNameOrId(COLLECTION);
    return true;
  } catch {
    return false;
  }
}

/**
 * The key that encrypts the stored authenticator keys: a file in the data folder, made on first use. PocketBase's
 * backups include it. It keeps the keys unreadable in the admin UI and in a copy of the database file alone.
 */
function key() {
  const file = `${$app.dataDir()}/crowdcad-two-step.key`;
  try {
    const saved = toString($os.readFile(file)).trim();
    if (saved.length === 32) return saved;
  } catch {
    // Not made yet.
  }
  const made = $security.randomString(32);
  $os.writeFile(file, made, 0o600);
  return made;
}

const hashCode = (userId, digits) => $security.hs256(`${userId}:${digits}`, key());

function openSecret(record, field) {
  try {
    return $security.decrypt(record.getString(field), key());
  } catch {
    throw refuse(409, 'two-step/unreadable', 'The saved authenticator key cannot be read. An administrator needs to reset it.');
  }
}

function find(app, userId) {
  try {
    return app.findRecordById(COLLECTION, userId);
  } catch {
    return null;
  }
}

function isOn(app, userId) {
  const record = find(app, userId);
  return !!record && record.getBool('active');
}

/** Accounts that are never asked, so they can't set one up either. Same list as MFA_EXEMPT in scripts/pocketbase-two-step.js. */
function isExempt(user) {
  return !user;
}

/** The parsed JSON body, with every value as a string. */
function body(e) {
  const info = e.requestInfo().body || {};
  return {
    mfaId: String(info.mfaId || ''),
    password: String(info.password || ''),
    newPassword: String(info.newPassword || ''),
    code: String(info.code || '').replace(/\D/g, ''),
    userId: String(info.userId || ''),
    ticket: String(info.ticket || ''),
  };
}

/** The account behind a password sign-in that's waiting for its second step. */
function userFromMfa(mfaId) {
  const expired = () => refuse(400, 'two-step/expired', 'That step expired. Start again with your password.');
  let mfa, user;
  try {
    mfa = $app.findMFAById(mfaId);
    user = $app.findRecordById('users', mfa.recordRef());
  } catch {
    throw expired();
  }
  if (mfa.collectionRef() !== user.collection().id || mfa.method() !== 'password') throw expired();
  if (mfa.hasExpired(user.collection().mfa.durationTime())) throw expired();
  return user;
}

function signedIn(e) {
  if (!e.auth || e.auth.collection().name !== 'users') throw refuse(401, 'two-step/signed-out', 'Sign in first.');
  return e.auth;
}

/** The account's password, typed again. Tries count with those at sign-in (../passwords/limit.js). */
function checkPassword(e, user, password) {
  const limit = require(`${__hooks}/passwords/limit.js`);
  const account = `users:${user.id}`;
  const { minutes } = password ? limit.start(e, account) : { minutes: 0 };
  if (minutes) throw refuse(429, 'two-step/password-locked', limit.message(minutes));
  if (!password || !user.validatePassword(password)) throw refuse(400, 'two-step/wrong-password', 'That password is not right.');
  limit.clear(e, account);
}

/** Saves a new password, if it follows the rule for one. */
function changePassword(user, password) {
  const wrong = require(`${__hooks}/passwords/rule.js`).passwordProblem(password);
  if (wrong) throw refuse(400, 'two-step/weak-password', wrong);
  user.setPassword(password);
  $app.save(user);
}

/**
 * Proof that the account just confirmed itself, good for 5 minutes: `steps` is 1 for the password, 2 for the password
 * and a code. The app asks for them once, then changes the account's two-step sign-in with the ticket, because a code
 * can't be used twice. Changing the password or signing out everywhere ends it.
 */
function ticket(user, steps) {
  return $security.createJWT({ sub: user.id, use: 'two-step', steps }, user.tokenKey() + key(), TICKET_SECONDS);
}

function checkTicket(user, value, steps) {
  try {
    const claims = $security.parseJWT(value, user.tokenKey() + key());
    if (claims.sub === user.id && claims.use === 'two-step' && Number(claims.steps) >= steps) return;
  } catch {
    // Expired, changed or missing.
  }
  throw refuse(400, 'two-step/confirm-again', "Confirm it's you again first.");
}

/**
 * Checks a code (or a recovery code) and uses it up. In one transaction, so the same code sent twice at once is
 * accepted once, and wrong ones are always counted. After 5 wrong codes the account waits 5 minutes, then twice as
 * long each time, up to an hour.
 */
function useCode(user, code) {
  let failure = null;
  $app.runInTransaction((tx) => {
    const record = find(tx, user.id);
    if (!record || !record.getBool('active')) {
      failure = refuse(400, 'two-step/not-set-up', 'No authenticator app is set up.');
      return;
    }
    const now = Date.now();
    if (record.getFloat('lockedUntil') > now) {
      failure = refuse(429, 'two-step/locked', 'Too many wrong codes. Wait a few minutes and try again.');
      return;
    }
    if (code.length === 6) {
      let secret;
      try {
        secret = openSecret(record, 'secret');
      } catch (err) {
        // Not thrown from in here: the transaction would wrap it.
        failure = err;
        return;
      }
      const step = totp.matchStep(secret, code, now, record.getFloat('lastStep'));
      if (step !== null) {
        record.set('lastStep', step);
        record.set('failures', 0);
        tx.save(record);
        return;
      }
    } else if (code.length === 10) {
      const left = recoveryHashes(record);
      const at = left.indexOf(hashCode(user.id, code));
      if (at >= 0) {
        left.splice(at, 1);
        record.set('recovery', left);
        record.set('failures', 0);
        tx.save(record);
        audit(tx, user, 'auth.recoveryCode', user.email(), `${left.length} left`);
        return;
      }
    }
    const failures = record.getFloat('failures') + 1;
    record.set('failures', failures);
    if (failures % TRIES === 0) {
      const minutes = Math.min(5 * Math.pow(2, failures / TRIES - 1), MAX_LOCK_MINUTES);
      record.set('lockedUntil', now + minutes * 60000);
    }
    tx.save(record);
    failure = refuse(400, 'two-step/wrong-code', 'That code is not right.');
  });
  if (failure) throw failure;
}

function recoveryHashes(record) {
  try {
    const list = JSON.parse(record.getString('recovery') || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** Ten new single-use codes: their hashes go on the record, the codes are returned to show once. Digits, so a phone's number pad can type them. */
function newRecoveryCodes(record) {
  const codes = [];
  for (let i = 0; i < RECOVERY_CODES; i++) codes.push($security.randomStringWithAlphabet(10, '0123456789'));
  record.set('recovery', codes.map((c) => hashCode(record.id, c)));
  return codes.map((c) => `${c.slice(0, 5)}-${c.slice(5)}`);
}

/** A new key waiting for its first code. The app that's already on keeps working until then. */
function startSetup(user) {
  if (isExempt(user)) throw refuse(403, 'two-step/exempt', "This account doesn't use two-step sign-in.");
  if (isOn($app, user.id)) throw refuse(409, 'two-step/already-on', 'An authenticator app is already set up.');
  const secret = $security.randomStringWithAlphabet(32, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567');
  let record = find($app, user.id);
  if (!record) {
    record = new Record($app.findCollectionByNameOrId(COLLECTION));
    record.set('id', user.id);
  }
  record.set('active', false);
  record.set('pending', $security.encrypt(secret, key()));
  record.set('pendingUntil', Date.now() + SETUP_MINUTES * 60000);
  $app.save(record);
  const label = encodeURIComponent(`${ISSUER}:${user.email()}`);
  return { secret, uri: `otpauth://totp/${label}?secret=${secret}&issuer=${ISSUER}&algorithm=SHA1&digits=6&period=30` };
}

/** Turns the app on once its first code is right. Returns the recovery codes. */
function finishSetup(user, code) {
  let failure = null;
  let codes = [];
  $app.runInTransaction((tx) => {
    const record = find(tx, user.id);
    if (!record || record.getBool('active') || !record.getString('pending') || record.getFloat('pendingUntil') < Date.now()) {
      failure = refuse(400, 'two-step/expired-setup', 'That setup expired. Start it again.');
      return;
    }
    let secret;
    try {
      secret = openSecret(record, 'pending');
    } catch (err) {
      failure = err;
      return;
    }
    const step = totp.matchStep(secret, code, Date.now(), 0);
    if (step === null) {
      failure = refuse(400, 'two-step/wrong-code', 'That code is not right.');
      return;
    }
    record.set('secret', record.getString('pending'));
    record.set('pending', '');
    record.set('pendingUntil', 0);
    record.set('active', true);
    record.set('lastStep', step);
    record.set('failures', 0);
    record.set('lockedUntil', 0);
    codes = newRecoveryCodes(record);
    tx.save(record);
  });
  if (failure) throw failure;
  return codes;
}

/** An audit row from the server, so it's there even if the browser never writes its own (src/lib/services/audit.ts). */
function audit(app, who, action, target, detail) {
  const row = new Record(app.findCollectionByNameOrId('audit'));
  row.set('t', Date.now());
  row.set('uid', who.id);
  row.set('actor', who.email());
  row.set('action', action);
  row.set('target', String(target || '').slice(0, 200));
  row.set('detail', String(detail || '').slice(0, 500));
  app.save(row);
}

/** The signed-in admin. */
function admin(e) {
  const user = signedIn(e);
  if (!user.getBool('isAdmin')) throw refuse(403, 'two-step/not-admin', 'Only an administrator can do this.');
  return user;
}

/** The signed-in admin, once their password in the request is right. */
function confirmedAdmin(e) {
  const user = admin(e);
  checkPassword(e, user, body(e).password);
  // A session from before two-step sign-in was required has to catch up first.
  if (policy() !== 'off' && !isOn($app, user.id)) {
    throw refuse(403, 'two-step/admin-needs-setup', 'Set up your own authenticator app first.');
  }
  return user;
}

/** For an admin acting on someone else's sign-in: who they are and who it's for, once their password is confirmed. */
function adminAndTarget(e) {
  const by = confirmedAdmin(e);
  let target;
  try {
    target = $app.findRecordById('users', body(e).userId);
  } catch {
    throw refuse(404, 'two-step/no-account', 'That account no longer exists.');
  }
  if (isExempt(target)) throw refuse(403, 'two-step/exempt', "This account doesn't use two-step sign-in.");
  return { admin: by, target };
}

/** Who must use two-step sign-in (src/lib/securitySettings.ts): off, admins or everyone. */
function policy() {
  try {
    const value = JSON.parse($app.findRecordById('settings', 'securitysetting').getString('value') || '{}');
    return value.mfa === 'admins' || value.mfa === 'everyone' ? value.mfa : 'off';
  } catch {
    return 'off';
  }
}

module.exports = {
  admin, adminAndTarget, answer, audit, body, changePassword, checkPassword, checkTicket, confirmedAdmin, find, finishSetup, isOn, newRecoveryCodes, ready,
  recoveryHashes, refuse, signedIn, startSetup, ticket, useCode, userFromMfa,
};
