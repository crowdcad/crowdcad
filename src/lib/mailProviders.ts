/** Mail services Settings > Email knows, so an admin enters only an address and a password or key. */
export type MailProviderId = 'gmail' | 'brevo' | 'resend' | 'other';

interface MailProvider {
  label: string;
  /** Its mail server (port 587); unset: the admin enters one. */
  host?: string;
  /** The user name: a fixed one, or 'sender' for the sender's address; unset: the admin enters one. */
  username?: string;
  usernameLabel?: string;
  /** What its password is called. */
  secret: string;
  steps: string[];
}

export const MAIL_PROVIDERS: Record<MailProviderId, MailProvider> = {
  gmail: {
    label: 'Gmail or Google Workspace',
    host: 'smtp.gmail.com',
    username: 'sender',
    secret: 'App password',
    steps: [
      'Turn on 2-Step Verification for the Google account, at myaccount.google.com/security.',
      'Make an app password named CrowdCAD, at myaccount.google.com/apppasswords. A Workspace may need its administrator to allow them.',
      'Enter the Gmail address and the app password here, not the usual Google password.',
    ],
  },
  brevo: {
    label: 'Brevo',
    host: 'smtp-relay.brevo.com',
    usernameLabel: 'SMTP login',
    secret: 'SMTP key',
    steps: [
      'Make an account at brevo.com and add your sender address or domain there.',
      'Copy the login and make a key on its SMTP & API page.',
    ],
  },
  resend: {
    label: 'Resend',
    host: 'smtp.resend.com',
    username: 'resend',
    secret: 'API key',
    steps: ["Make an account at resend.com and add your organization's domain, with the DNS records it shows.", 'Make an API key that may send email.', 'Use a sender address at that domain.'],
  },
  other: {
    label: 'Another mail server',
    secret: 'Password',
    steps: ["Ask your mail provider for its SMTP server, port, user name and password. Port 587 or 465 is usual. Microsoft 365 is turning off password sign-in for sending mail, so it may refuse."],
  },
};

export const providerOf = (host: string): MailProviderId =>
  (Object.keys(MAIL_PROVIDERS) as MailProviderId[]).find((id) => MAIL_PROVIDERS[id].host === host.toLowerCase()) ?? 'other';

/** An address that opens only on this computer or its own network, so an emailed link to it doesn't work elsewhere. */
export const onlyLocal = (hostname: string): boolean =>
  hostname === 'localhost' ||
  !hostname.includes('.') ||
  /\.(local|lan|internal|home\.arpa)$/i.test(hostname) ||
  /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(hostname);
