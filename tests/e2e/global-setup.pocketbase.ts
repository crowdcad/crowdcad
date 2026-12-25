import { spawnSync } from 'node:child_process';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.join(__dirname, '../../.env.test.local') });

const PB_URL = `http://127.0.0.1:${process.env.E2E_PB_PORT || '8090'}`;
const ADMIN_EMAIL = process.env.PB_E2E_ADMIN_EMAIL ?? 'admin@pbtest.local';
const ADMIN_PASSWORD = process.env.PB_E2E_ADMIN_PASSWORD ?? 'Admin1234567890!';


type AdminHeaders = { 'Content-Type': string; Authorization: string };

async function pbFetch(apiPath: string, options: RequestInit = {}) {
  return fetch(`${PB_URL}${apiPath}`, options);
}

async function getAdminToken(): Promise<string> {
  const res = await pbFetch('/api/collections/_superusers/auth-with-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identity: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`[global-setup:pb] Superadmin auth failed: ${res.status} — ${body}`);
  }
  const { token } = (await res.json()) as { token: string };
  return token;
}

/** The setup every install runs, so the tests get the same fields and access rules (scripts/pocketbase-schema.js). */
function runSetupScript(): void {
  const setup = spawnSync(process.execPath, [path.join(__dirname, '../../scripts/setup-pocketbase.js')], {
    // Named here, so a developer's own .env.local can't point the script at a real server.
    env: { ...process.env, PB_URL, PB_ADMIN_EMAIL: ADMIN_EMAIL, PB_ADMIN_PASSWORD: ADMIN_PASSWORD },
    encoding: 'utf8',
  });
  if (setup.status !== 0) throw new Error(`[global-setup:pb] setup-pocketbase.js failed:\n${setup.stdout}\n${setup.stderr}`);
}

async function wipeCollection(headers: AdminHeaders, col: string): Promise<void> {
  const res = await pbFetch(`/api/collections/${col}/records?perPage=500`, { headers });
  if (!res.ok) return;
  const { items } = (await res.json()) as { items: Array<{ id: string }> };
  await Promise.all(
    items.map((item) =>
      pbFetch(`/api/collections/${col}/records/${item.id}`, { method: 'DELETE', headers }),
    ),
  );
}

async function ensureTestUser(
  headers: AdminHeaders,
  email: string,
  password: string,
): Promise<void> {
  // Delete existing test user if present
  const filter = encodeURIComponent(`email="${email}"`);
  const listRes = await pbFetch(`/api/collections/users/records?filter=${filter}`, { headers });
  if (listRes.ok) {
    const { items } = (await listRes.json()) as { items: Array<{ id: string }> };
    await Promise.all(
      items.map((item) =>
        pbFetch(`/api/collections/users/records/${item.id}`, { method: 'DELETE', headers }),
      ),
    );
  }

  const createRes = await pbFetch('/api/collections/users/records', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      email,
      password,
      passwordConfirm: password,
      emailVisibility: true,
      verified: true,
    }),
  });
  if (!createRes.ok) {
    const body = await createRes.text();
    throw new Error(
      `[global-setup:pb] Failed to create test user: ${createRes.status} — ${body}`,
    );
  }
}

async function globalSetup(): Promise<void> {
  const email = process.env.E2E_TEST_EMAIL;
  const password = process.env.E2E_TEST_PASSWORD;
  if (!email || !password) {
    throw new Error('E2E_TEST_EMAIL and E2E_TEST_PASSWORD must be set in .env.test.local');
  }

  const token = await getAdminToken();
  const headers: AdminHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  runSetupScript();

  // Wipe all data collections to ensure a clean state for every test run
  await Promise.all([
    wipeCollection(headers, 'venues'),
    wipeCollection(headers, 'events'),
    wipeCollection(headers, '_storage'),
    wipeCollection(headers, 'dispatchLogs'),
  ]);

  // Re-create the test user with known credentials
  await ensureTestUser(headers, email, password);

  console.log(`[global-setup:pb] Ready. Test user: ${email}`);
}

export default globalSetup;
