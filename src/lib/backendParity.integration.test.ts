/**
 * Everything the app keeps comes back after a save, on both backends: each full record of backendParity.samples.ts
 * is written and read again. PocketBase silently drops a field its schema lacks, or changes one of the wrong type.
 * Skipped unless a backend is configured (npm run test:integration, npm run test:pocketbase).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { ServerStore } from '@/lib/server/serverStore';
import { SAMPLES } from './backendParity.samples';

const pbUrl = process.env.PB_TEST_URL;
const firestore = !!process.env.FIRESTORE_EMULATOR_HOST && !pbUrl;
const run = firestore || (pbUrl && process.env.PB_ADMIN_EMAIL && process.env.PB_ADMIN_PASSWORD) ? describe : describe.skip;

run(`saving and reloading on ${firestore ? 'the Firestore emulator' : 'PocketBase'}`, () => {
  let store: ServerStore;

  beforeAll(async () => {
    if (firestore) {
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ??= 'demo-crowdcad';
      store = await (await import('@/lib/server/firestoreServerStore')).createFirestoreServerStore();
    } else {
      process.env.PB_URL = pbUrl;
      store = await (await import('@/lib/server/pocketbaseServerStore')).createPocketbaseServerStore();
    }
    // Loading a backend's client the first time can take longer than the default 10 seconds.
  }, 60_000);

  it.each(Object.entries(SAMPLES))('%s keeps every field', async (collection, sample) => {
    const { id = 'parityrecord001', ...fields } = sample as { id?: string };
    const path = `${collection}/${id}`;
    await store.runTransaction(path, async (tx) => tx.set(path, fields));
    const { data } = await store.get<Record<string, unknown>>(path);
    const kept = { ...data };
    delete kept.id;
    // Rows of the audit log can't be deleted, so only the rest are cleaned up.
    if (collection !== 'audit') await store.deleteTree(path);
    expect(kept).toEqual(fields);
  });
});
