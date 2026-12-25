/**
 * Two-step sign-in's part of a PocketBase server, for scripts/setup-pocketbase.js and the e2e setup: the `twoStep`
 * collection that pb_hooks/two-step.pb.js keeps authenticator apps in, and the users collection's MFA rule.
 */

// Two-step sign-in (Profile > Admin > Security, src/lib/securitySettings.ts):
// PocketBase's own MFA, password then a code from an authenticator app
// (pb_hooks/two-step.pb.js), or by email on a server without that hook. The
// MFA rule reads the security settings record, so the server refuses a token
// without the code whenever an admin has asked for it ('admins' or
// 'everyone'), and changing the setting in the app takes effect at each
// account's next sign-in with no restart. An account that set up an app is
// always asked, whatever the setting.
//
// One-time codes also let an account without an app sign in with an emailed
// code alone through the API, which is no weaker than the password-reset
// email. PocketBase needs a second method of its own turned on for MFA, so
// they stay on; without SMTP they're never sent.
const MFA_EXEMPT = [
];
const MFA_REQUIRED = [
  "@collection.settings:sec.id ?= 'securitysetting'",
  "(@collection.settings:sec.value.mfa ?= 'everyone' || (@collection.settings:sec.value.mfa ?= 'admins' && isAdmin = true))",
  ...MFA_EXEMPT,
].join(' && ');
const MFA_RULE = `(${MFA_REQUIRED}) || (@collection.twoStep:app.id ?= id && @collection.twoStep:app.active ?= true)`;

/**
 * Authenticator apps, one record per account with the account's id (pb_hooks/two-step/lib.js). Superusers only: the
 * app goes through the hook's routes. The keys are encrypted and the recovery codes hashed.
 */
const COLLECTION = {
  name: 'twoStep',
  type: 'base',
  fields: [
    { name: 'active', type: 'bool' },
    { name: 'secret', type: 'text', hidden: true },
    { name: 'pending', type: 'text', hidden: true },
    { name: 'pendingUntil', type: 'number' },
    { name: 'lastStep', type: 'number' },
    { name: 'recovery', type: 'json', hidden: true },
    { name: 'failures', type: 'number' },
    { name: 'lockedUntil', type: 'number' },
  ],
  listRule: null,
  viewRule: null,
  createRule: null,
  updateRule: null,
  deleteRule: null,
};

/** Needs the `settings` collection, and `role` and `isAdmin` on `users`: the rule reads them. Safe to run again. */
async function ensureTwoStep(pbFetch, headers) {
  const found = await pbFetch(`/api/collections/${COLLECTION.name}`, { headers });
  if (!found.ok) {
    const made = await pbFetch('/api/collections', { method: 'POST', headers, body: JSON.stringify(COLLECTION) });
    if (!made.ok) throw new Error(`Failed to create collection '${COLLECTION.name}': ${made.status} — ${await made.text()}`);
    console.log(`  [create] ${COLLECTION.name}`);
  }
  const res = await pbFetch('/api/collections/users', {
    method: 'PATCH',
    headers,
    body: JSON.stringify({
      mfa: { enabled: true, duration: 1800, rule: MFA_RULE },
      otp: { enabled: true, duration: 300, length: 6 },
    }),
  });
  if (!res.ok) throw new Error(`Failed to set up two-step sign-in on 'users': ${res.status} — ${await res.text()}`);
  console.log('  [update] users two-step sign-in (follows the security settings; off until an admin turns it on)');
}

module.exports = { ensureTwoStep };
