/**
 * Settings > Email (src/components/profile/admin-email-section.tsx): an admin sets up the mail server from the app,
 * without PocketBase's own admin screens. Changing it needs the admin's password, and settings are kept only once the
 * mail server has accepted a test message.
 */
routerAdd('GET', '/api/crowdcad/email', (e) => {
  const lib = require(`${__hooks}/two-step/lib.js`);
  const mail = require(`${__hooks}/email/lib.js`);
  return lib.answer(e, () => {
    lib.admin(e);
    return e.json(200, mail.current());
  });
});

routerAdd('POST', '/api/crowdcad/email', (e) => {
  const lib = require(`${__hooks}/two-step/lib.js`);
  const mail = require(`${__hooks}/email/lib.js`);
  return lib.answer(e, () => {
    const admin = lib.confirmedAdmin(e);
    const input = mail.read(e.requestInfo().body || {}, lib.refuse);
    mail.saveAndTest(input, admin.email(), lib.refuse);
    lib.audit($app, admin, 'settings.change', 'email', `on: ${input.senderAddress} through ${input.host}`);
    return e.json(200, mail.current());
  });
});

routerAdd('POST', '/api/crowdcad/email/off', (e) => {
  const lib = require(`${__hooks}/two-step/lib.js`);
  const mail = require(`${__hooks}/email/lib.js`);
  return lib.answer(e, () => {
    const admin = lib.confirmedAdmin(e);
    mail.turnOff();
    lib.audit($app, admin, 'settings.change', 'email', 'off');
    return e.json(200, mail.current());
  });
});
