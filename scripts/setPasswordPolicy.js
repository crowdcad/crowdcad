#!/usr/bin/env node
/*
Makes this Firebase project itself refuse new passwords shorter than 12
characters, whatever sends them. The app already asks for that (and refuses
common passwords); this covers requests that go around the app. Existing
passwords keep working. Run it once per project.

Before running, set GOOGLE_APPLICATION_CREDENTIALS to a service account JSON
path. The same setting is in the Firebase console, under Authentication >
Settings > Password policy.

Usage:
  node scripts/setPasswordPolicy.js
*/

const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { MIN_PASSWORD } = require('../pb_hooks/passwords/rule');

if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.error('Set GOOGLE_APPLICATION_CREDENTIALS to a service account JSON path before running.');
  process.exit(1);
}

initializeApp();

getAuth()
  .projectConfigManager()
  .updateProjectConfig({
    passwordPolicyConfig: { enforcementState: 'ENFORCE', forceUpgradeOnSignin: false, constraints: { minLength: MIN_PASSWORD } },
  })
  .then(
    () => console.log(`New passwords in this project need ${MIN_PASSWORD} characters or more.`),
    (err) => {
      console.error(err.message || err);
      process.exit(1);
    },
  );
