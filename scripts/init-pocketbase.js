#!/usr/bin/env node
/**
 * init-pocketbase.js
 *
 * One-shot setup for a server run from environment variables alone (the
 * `setup` service in deploy/server/docker-compose.yml). Safe to run on every
 * start:
 *   1. waits for PocketBase to answer;
 *   2. creates or updates CrowdCAD's collections and access rules
 *      (setup-pocketbase.js);
 *   3. with CROWDCAD_ADMIN_EMAIL and CROWDCAD_ADMIN_PASSWORD set, makes that
 *      CrowdCAD account (if it doesn't exist yet) and gives it admin access.
 *      An existing account keeps its password.
 *
 * Usage:
 *   PB_URL=http://pocketbase:8090 \
 *   PB_ADMIN_EMAIL=superuser@example.com PB_ADMIN_PASSWORD=... \
 *   CROWDCAD_ADMIN_EMAIL=you@example.com CROWDCAD_ADMIN_PASSWORD=... \
 *   node scripts/init-pocketbase.js
 */

const path = require('path');
const { spawnSync } = require('child_process');

const PB_URL = (process.env.PB_URL ?? 'http://127.0.0.1:8090').replace(/\/$/, '');
const WAIT_SECONDS = Number(process.env.PB_WAIT_SECONDS ?? 120);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForPocketBase() {
  const until = Date.now() + WAIT_SECONDS * 1000;
  for (;;) {
    try {
      const res = await fetch(`${PB_URL}/api/health`);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    if (Date.now() > until) throw new Error(`PocketBase didn't answer at ${PB_URL} within ${WAIT_SECONDS} s.`);
    await sleep(2000);
  }
}

async function pbJson(apiPath, { token, method = 'GET', body } = {}) {
  const res = await fetch(`${PB_URL}${apiPath}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${apiPath}: ${res.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

async function ensureCrowdcadAdmin(email, password) {
  if (/["\\\s]/.test(email) || !email.includes('@')) throw new Error(`CROWDCAD_ADMIN_EMAIL isn't a usable email: ${email}`);
  const { token } = await pbJson('/api/collections/_superusers/auth-with-password', {
    method: 'POST',
    body: { identity: process.env.PB_ADMIN_EMAIL, password: process.env.PB_ADMIN_PASSWORD },
  });
  const filter = encodeURIComponent(`email = "${email}"`);
  const found = await pbJson(`/api/collections/users/records?perPage=1&filter=${filter}`, { token });
  const user = found.items[0];
  if (!user) {
    const created = await pbJson('/api/collections/users/records', {
      token,
      method: 'POST',
      body: { email, password, passwordConfirm: password, verified: true, isAdmin: true },
    });
    console.log(`Created the CrowdCAD admin ${email}.`);
    return { token, adminId: created.id };
  } else if (!user.isAdmin) {
    await pbJson(`/api/collections/users/records/${user.id}`, { token, method: 'PATCH', body: { isAdmin: true } });
    console.log(`${email} is a CrowdCAD admin now.`);
  } else {
    console.log(`${email} is already a CrowdCAD admin.`);
  }
  return { token, adminId: user.id };
}

async function main() {
  await waitForPocketBase();

  const setup = spawnSync(process.execPath, [path.join(__dirname, 'setup-pocketbase.js')], { stdio: 'inherit' });
  if (setup.status !== 0) process.exit(setup.status ?? 1);

  const email = process.env.CROWDCAD_ADMIN_EMAIL;
  const password = process.env.CROWDCAD_ADMIN_PASSWORD;
  if (!email || !password) {
    console.log('No CROWDCAD_ADMIN_EMAIL set: sign up in the app, then run scripts/setAdminPocketbase.js to make yourself admin.');
    return;
  }
  const { token, adminId } = await ensureCrowdcadAdmin(email.trim(), password);

}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
