/** Sending email from this PocketBase server, for the routes in ../email.pb.js. */
const PORTS = [25, 465, 587, 2465, 2525, 2587];
// These ports are encrypted from the first byte; on the others PocketBase upgrades the connection, and its password
// sign-in refuses to go over one that stayed unencrypted.
const TLS_PORTS = [465, 2465];

const ADDRESS = /^[^\s@"<>\\,;]+@[^\s@"<>\\,;]+\.[^\s@"<>\\,;]+$/;
const HOST = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i;
const LOCAL_HOST = /^(localhost|127\.\d+\.\d+\.\d+)$/i;

/** What's set now. Never the password, only whether there is one. */
function current() {
  const { smtp, meta } = $app.settings();
  return {
    enabled: smtp.enabled,
    host: smtp.host,
    port: smtp.port,
    username: smtp.username,
    hasPassword: !!smtp.password,
    senderName: meta.senderName,
    senderAddress: meta.senderAddress,
    appUrl: meta.appURL,
  };
}

/** The request's settings, checked. Throws `refuse(...)` for one that can't work. */
function read(body, refuse) {
  const text = (name, max) => String(body[name] || '').trim().slice(0, max);
  const wrong = (message) => refuse(400, 'email/invalid', message);
  const input = {
    host: text('host', 200),
    port: Number(body.port),
    username: text('username', 200),
    smtpPassword: String(body.smtpPassword || '').slice(0, 500),
    senderName: text('senderName', 100).replace(/[\r\n"<>]/g, ''),
    senderAddress: text('senderAddress', 200),
    appUrl: text('appUrl', 300).replace(/\/+$/, ''),
  };
  if (!HOST.test(input.host)) throw wrong('Enter the mail server, like smtp.example.org.');
  // Mail ports only, so this can't be used to try other services on the server's network.
  if (!PORTS.includes(input.port) && !LOCAL_HOST.test(input.host)) throw wrong(`Use one of these ports: ${PORTS.join(', ')}.`);
  if (!(input.port > 0 && input.port < 65536)) throw wrong('Enter a port number.');
  if (!ADDRESS.test(input.senderAddress)) throw wrong('Enter a full sender address, like alerts@example.org.');
  if (!/^https?:\/\/[^\s/?#@]+$/i.test(input.appUrl)) throw wrong("This page's address can't be used in links.");
  return input;
}

/** Puts the settings in place and sends one message with them; puts the old ones back if it isn't accepted. */
function saveAndTest(input, to, refuse) {
  const settings = $app.settings();
  const { smtp, meta } = settings;
  const before = {
    smtp: { enabled: smtp.enabled, host: smtp.host, port: smtp.port, username: smtp.username, password: smtp.password, tls: smtp.tls, authMethod: smtp.authMethod },
    meta: { senderName: meta.senderName, senderAddress: meta.senderAddress, appURL: meta.appURL },
  };
  const sameServer = smtp.host === input.host && smtp.port === input.port && smtp.username === input.username;
  // A saved password only ever goes to the server it was entered for.
  if (input.username && !input.smtpPassword && !(sameServer && smtp.password)) {
    throw refuse(400, 'email/invalid', 'Enter the password or key for this mail server.');
  }
  const put = (values) => {
    Object.assign(settings.smtp, values.smtp);
    Object.assign(settings.meta, values.meta);
    $app.save(settings);
  };
  put({
    smtp: {
      enabled: true,
      host: input.host,
      port: input.port,
      username: input.username,
      password: input.username ? input.smtpPassword || smtp.password : '',
      tls: TLS_PORTS.includes(input.port),
      authMethod: 'PLAIN',
    },
    meta: { senderName: input.senderName || 'CrowdCAD', senderAddress: input.senderAddress, appURL: input.appUrl },
  });
  try {
    $app.newMailClient().send(
      new MailerMessage({
        from: { name: input.senderName || 'CrowdCAD', address: input.senderAddress },
        to: [{ address: to }],
        subject: 'CrowdCAD can send email',
        html: `<p>This is the test message from CrowdCAD at ${input.appUrl}. Password resets and address checks now go out by email.</p>`,
      }),
    );
  } catch (err) {
    put(before);
    throw refuse(400, 'email/not-sent', `Nothing was saved. The mail server said: ${plain(err)}`);
  }
}

/** The mail server's own words, without the parts PocketBase adds. */
function plain(err) {
  const said = String((err && (err.value ? err.value.toString() : err.message)) || err).replace(/^GoError:\s*/, '').replace(/ at .*\(native\).*$/s, '');
  return said.slice(0, 300) || 'nothing';
}

function turnOff() {
  const settings = $app.settings();
  Object.assign(settings.smtp, { enabled: false, password: '' });
  $app.save(settings);
}

module.exports = { current, read, saveAndTest, turnOff };
