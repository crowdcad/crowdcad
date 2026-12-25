/**
 * Two-step sign-in with an authenticator app, on the PocketBase server. PocketBase's own MFA decides who is asked
 * (the users collection's MFA rule, scripts/pocketbase-two-step.js) and won't issue a session after the password alone;
 * these routes add the authenticator as the second step, next to PocketBase's emailed codes. They need no email
 * and no outside service. The app side is src/lib/services/pocketbase/PocketbaseAuthService.ts.
 *
 * PocketBase runs each handler on its own, so each one loads the library itself.
 */

// Whether this server has authenticator apps and can send email.
routerAdd('GET', '/api/crowdcad/two-step', (e) => {
  const lib = require(`${__hooks}/two-step/lib.js`);
  return e.json(200, { available: lib.ready(), email: $app.settings().smtp.enabled });
});

// The signed-in account's own.
routerAdd('GET', '/api/crowdcad/two-step/status', (e) => {
  const lib = require(`${__hooks}/two-step/lib.js`);
  return lib.answer(e, () => {
    const record = lib.find($app, lib.signedIn(e).id);
    const on = !!record && record.getBool('active');
    return e.json(200, { enrolled: on, recoveryCodesLeft: on ? lib.recoveryHashes(record).length : 0 });
  });
});

// After the password: is there an app to ask for a code from, or one to set up?
routerAdd('POST', '/api/crowdcad/two-step/challenge', (e) => {
  const lib = require(`${__hooks}/two-step/lib.js`);
  return lib.answer(e, () => e.json(200, { enrolled: lib.isOn($app, lib.userFromMfa(lib.body(e).mfaId).id) }));
});

// The second step of a sign-in: a code from the app, or a recovery code. Answers with the session.
routerAdd('POST', '/api/crowdcad/two-step/verify', (e) => {
  const lib = require(`${__hooks}/two-step/lib.js`);
  return lib.answer(e, () => {
    const input = lib.body(e);
    const user = lib.userFromMfa(input.mfaId);
    lib.useCode(user, input.code);
    // PocketBase checks and uses up the mfaId itself.
    return $apis.recordAuthResponse(e, user, 'totp', { ticket: lib.ticket(user, 2) });
  });
});

// Setting up: during a sign-in that requires it (mfaId), or signed in with the password just confirmed (ticket).
routerAdd('POST', '/api/crowdcad/two-step/setup', (e) => {
  const lib = require(`${__hooks}/two-step/lib.js`);
  return lib.answer(e, () => {
    const input = lib.body(e);
    const user = input.mfaId ? lib.userFromMfa(input.mfaId) : lib.signedIn(e);
    if (!input.mfaId) lib.checkTicket(user, input.ticket, 1);
    return e.json(200, lib.startSetup(user));
  });
});

// The first code turns it on. During a sign-in, that code is also the second step.
routerAdd('POST', '/api/crowdcad/two-step/setup/finish', (e) => {
  const lib = require(`${__hooks}/two-step/lib.js`);
  return lib.answer(e, () => {
    const input = lib.body(e);
    if (!input.mfaId) return e.json(200, { recoveryCodes: lib.finishSetup(lib.signedIn(e), input.code) });
    const user = lib.userFromMfa(input.mfaId);
    const recoveryCodes = lib.finishSetup(user, input.code);
    return $apis.recordAuthResponse(e, user, 'totp', { recoveryCodes });
  });
});

routerAdd('POST', '/api/crowdcad/two-step/remove', (e) => {
  const lib = require(`${__hooks}/two-step/lib.js`);
  return lib.answer(e, () => {
    const user = lib.signedIn(e);
    lib.checkTicket(user, lib.body(e).ticket, 2);
    const record = lib.find($app, user.id);
    if (record) $app.delete(record);
    return e.json(200, { ok: true });
  });
});

routerAdd('POST', '/api/crowdcad/two-step/recovery-codes', (e) => {
  const lib = require(`${__hooks}/two-step/lib.js`);
  return lib.answer(e, () => {
    const user = lib.signedIn(e);
    lib.checkTicket(user, lib.body(e).ticket, 2);
    const record = lib.find($app, user.id);
    if (!record || !record.getBool('active')) return e.json(400, { code: 'two-step/not-set-up', message: 'No authenticator app is set up.' });
    const recoveryCodes = lib.newRecoveryCodes(record);
    $app.save(record);
    return e.json(200, { recoveryCodes });
  });
});

// Changes the signed-in account's password. PocketBase ends every session when a password changes; this answers with a
// new one for the browser that changed it, so the person isn't signed out by their own change.
routerAdd('POST', '/api/crowdcad/two-step/password', (e) => {
  const lib = require(`${__hooks}/two-step/lib.js`);
  return lib.answer(e, () => {
    const user = lib.signedIn(e);
    const input = lib.body(e);
    lib.checkPassword(e, user, input.password);
    lib.changePassword(user, input.newPassword);
    return e.json(200, { token: user.newAuthToken() });
  });
});

// Ends every session the signed-in account has, this one too.
routerAdd('POST', '/api/crowdcad/two-step/sign-out-everywhere', (e) => {
  const lib = require(`${__hooks}/two-step/lib.js`);
  return lib.answer(e, () => {
    const user = lib.signedIn(e);
    user.refreshTokenKey();
    $app.save(user);
    lib.audit($app, user, 'auth.signOutEverywhere', user.email(), '');
    return e.json(200, { ok: true });
  });
});

// An admin removes someone's app (a lost phone) and signs them out everywhere.
routerAdd('POST', '/api/crowdcad/two-step/admin/reset', (e) => {
  const lib = require(`${__hooks}/two-step/lib.js`);
  return lib.answer(e, () => {
    const { admin, target } = lib.adminAndTarget(e);
    $app.runInTransaction((tx) => {
      const record = lib.find(tx, target.id);
      if (record) tx.delete(record);
      target.refreshTokenKey();
      tx.save(target);
      lib.audit(tx, admin, 'admin.resetTwoStep', target.email(), '');
    });
    return e.json(200, { ok: true });
  });
});

// An admin makes a password reset link to hand over, for servers with no email. It's PocketBase's own reset token:
// it works once, for as long as the users collection allows (30 minutes unless changed). Two-step sign-in still applies.
routerAdd('POST', '/api/crowdcad/two-step/admin/password-link', (e) => {
  const lib = require(`${__hooks}/two-step/lib.js`);
  return lib.answer(e, () => {
    const { admin, target } = lib.adminAndTarget(e);
    lib.audit($app, admin, 'admin.passwordLink', target.email(), '');
    return e.json(200, {
      token: target.newPasswordResetToken(),
      minutes: Math.floor(target.collection().passwordResetToken.duration / 60),
    });
  });
});

// An account with an authenticator app signs in with it: an emailed code or another sign-in method can't stand in.
// A password that signs in on its own comes with a ticket for setting an app up.
onRecordAuthRequest((e) => {
  const lib = require(`${__hooks}/two-step/lib.js`);
  const method = e.authMethod;
  if (method && method !== 'password' && method !== 'totp' && lib.isOn($app, e.record.id)) {
    throw new ForbiddenError('This account signs in with its authenticator app.');
  }
  if (method === 'password' && lib.ready()) e.meta = { ticket: lib.ticket(e.record, 1) };
  e.next();
}, 'users');

// Deleting an account deletes its authenticator key.
onRecordAfterDeleteSuccess((e) => {
  const lib = require(`${__hooks}/two-step/lib.js`);
  const record = lib.find(e.app, e.record.id);
  if (record) e.app.delete(record);
  e.next();
}, 'users');
