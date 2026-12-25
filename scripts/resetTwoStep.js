#!/usr/bin/env node
/*
Removes a person's authenticator app (Firebase), for when they've lost their
phone. On their next visit, if the organization requires two-step sign-in,
they're asked to set up a new one. Record why in your own records; the
person's next sign-in and new setup appear in the audit log.

On PocketBase an admin does this in the app instead: Settings > People, the
key icon next to the person's name (docs/COMPLIANCE.md).

Usage:
  node scripts/resetTwoStep.js <email>

Ensure you have a service account JSON and set `GOOGLE_APPLICATION_CREDENTIALS`.
*/

const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');

if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.error('Set GOOGLE_APPLICATION_CREDENTIALS to a service account JSON path before running.');
  process.exit(1);
}

const email = process.argv[2];
if (!email) {
  console.error('Usage: node scripts/resetTwoStep.js <email>');
  process.exit(1);
}

initializeApp();

async function run() {
  const auth = getAuth();
  const user = await auth.getUserByEmail(email);
  await auth.updateUser(user.uid, { multiFactor: { enrolledFactors: null } });
  // End their existing sessions too, so a lost phone or laptop stays signed out.
  await auth.revokeRefreshTokens(user.uid);
  console.log(`Removed the authenticator app for ${email} and signed them out everywhere.`);
}

run().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
