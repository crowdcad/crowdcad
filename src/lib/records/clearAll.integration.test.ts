/**
 * Clearing the organization's records (src/lib/records/server.ts) against a real backend. It empties the database,
 * so it runs only with CLEAR_TEST=1, alone and last, on the scratch PocketBase of npm run test:pocketbase or the
 * Firestore emulator of npm run test:integration.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type PocketBase from 'pocketbase';
import type { ServerStore } from '@/lib/server/serverStore';
import { clearAllRecords } from './server';

const url = process.env.PB_TEST_URL;
const run = process.env.CLEAR_TEST === '1' && url && process.env.PB_ADMIN_EMAIL && process.env.PB_ADMIN_PASSWORD ? describe : describe.skip;

run('clearing all records on PocketBase', () => {
  let store: ServerStore;
  let su: PocketBase;
  const by = { uid: 'admin-test', actor: 'admin@x.org' };
  const make = async (collection: string, data: Record<string, unknown> | FormData) => (await su.collection(collection).create(data)).id;
  const ids = async (collection: string) => (await su.collection(collection).getFullList()).map((r) => r.id);
  const map = (name: string) => {
    const form = new FormData();
    form.append('path', `venue_maps/${name}`);
    form.append('file', new File(['map'], name));
    return make('_storage', form);
  };

  beforeAll(async () => {
    process.env.PB_URL = url;
    process.env.NEXT_PUBLIC_BACKEND = 'pocketbase';
    const pb = await import('@/lib/server/pocketbaseServerStore');
    store = await pb.createPocketbaseServerStore();
    su = await (await pb.pocketbaseSuperuser())();
  });

  it('counts first, then deletes everything but holds, accounts, settings and the audit log', async () => {
    // What the suites before this one left goes too: start from nothing but this test's records.
    for (const e of await su.collection('events').getFullList({ filter: 'legalHold = true' })) await su.collection('events').update(e.id, { legalHold: false });
    await clearAllRecords(store, by, { dryRun: false });

    const heldMap = await map('held.png');
    await map('gone.png');
    const running = await make('events', { name: 'Running', userId: 'u', status: 'active', ended: false, date: new Date().toISOString().slice(0, 10), createdAt: new Date().toISOString() });
    await make('events', { name: 'Ended', userId: 'u', ended: true, endedAt: Date.now() });
    const held = await make('events', { name: 'Held', userId: 'u', ended: true, legalHold: true, venue: { layers: [{ mapUrl: `${url}/api/files/_storage/${heldMap}/held.png` }] } });
    for (const eventId of [running, held]) {
      await make('calendar', { id: eventId, eventId, name: 'x' });
      await make('dispatchLogs', { eventId, userId: 'u' });
    }
    await make('venues', { name: 'Hall', userId: 'u' });
    const person = await make('roster', { name: 'Pat' });
    await make('rosterNotes', { id: person, notes: 'n' });
    const [users, settings, audit] = [await ids('users'), await ids('settings'), await ids('audit')];

    const plan = await clearAllRecords(store, by, { dryRun: true });
    expect(plan).toEqual({ events: 2, running: 1, held: [{ id: held, name: 'Held' }], venues: 1, roster: 1, maps: true });
    expect(await ids('events')).toHaveLength(3);
    expect(await ids('audit')).toEqual(audit);

    expect(await clearAllRecords(store, by, { dryRun: false })).toMatchObject({ events: 2, venues: 1, roster: 1 });
    expect(await ids('events')).toEqual([held]);
    expect(await ids('calendar')).toEqual([held]);
    expect((await su.collection('dispatchLogs').getFullList()).map((r) => r.eventId)).toEqual([held]);
    expect(await ids('_storage')).toEqual([heldMap]);
    for (const collection of ['venues', 'roster', 'rosterNotes']) expect(await ids(collection)).toEqual([]);
    expect(await ids('users')).toEqual(users);
    expect(await ids('settings')).toEqual(settings);
    const after = await su.collection('audit').getFullList();
    expect(audit.every((id) => after.some((r) => r.id === id))).toBe(true);
    expect(after.filter((r) => r.action === 'records.clear' && /^2 events, 1 venues.*1 events kept/.test(r.detail))).toHaveLength(1);
  });
});

(process.env.CLEAR_TEST === '1' && process.env.FIRESTORE_EMULATOR_HOST && !url ? describe : describe.skip)('clearing all records on the Firestore emulator', () => {
  it('deletes everything but holds, accounts, settings and the audit log', async () => {
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ??= 'demo-crowdcad';
    const store = await (await import('@/lib/server/firestoreServerStore')).createFirestoreServerStore();
    const docs: Record<string, object> = {
      'events/clr1': { name: 'Ended', userId: 'u', ended: true },
      'events/clr1/field/state': { requests: [] },
      'events/clr2': { name: 'Held', userId: 'u', ended: true, legalHold: true },
      'events/clr2/field/state': { requests: [] },
      'calendar/clr1': { eventId: 'clr1' },
      'calendar/clr2': { eventId: 'clr2' },
      'venues/clr1': { name: 'Hall' },
      'roster/clr1': { name: 'Pat' },
      'rosterNotes/clr1': { notes: 'n' },
      'users/clr1': { email: 'a@x.org' },
      'settings/clr1': { key: 'k' },
      'audit/clr1': { action: 'auth.signIn' },
    };
    await store.runTransaction('clear', async (tx) => Object.entries(docs).forEach(([path, data]) => tx.set(path, data)));
    const left = async () => {
      const there = await Promise.all(Object.keys(docs).map(async (path) => ((await store.get(path)).exists ? path : null)));
      return there.filter(Boolean);
    };
    const by = { uid: 'admin-test', actor: 'admin@x.org' };
    const plan = await clearAllRecords(store, by, { dryRun: true });
    expect(plan.held).toContainEqual({ id: 'clr2', name: 'Held' });
    expect(await left()).toHaveLength(12);
    await clearAllRecords(store, by, { dryRun: false });
    expect(await left()).toEqual(['events/clr2', 'events/clr2/field/state', 'calendar/clr2', 'users/clr1', 'settings/clr1', 'audit/clr1']);
  });
});
