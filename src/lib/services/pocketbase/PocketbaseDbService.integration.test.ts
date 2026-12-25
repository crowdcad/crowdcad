/**
 * The browser's PocketBase transactions against a real PocketBase: overlapping ones in one page, several
 * dispatchers saving at once, and a write from elsewhere between a transaction's read and its write, lose nothing. Skipped unless
 * PB_TEST_URL, PB_ADMIN_EMAIL and PB_ADMIN_PASSWORD are set; run it on a scratch instance with
 * npm run test:pocketbase.
 */
import PocketBase from 'pocketbase';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Event } from '@/app/types';
import { getPendingTransportSurgeThreshold, getSurgeLimitPercent, getUnassignedCallSurgeSeconds } from '@/lib/teamAvailability';
import type { IDbService } from '../IDbService';
import { createPocketbaseServerStore } from '@/lib/server/pocketbaseServerStore';

const url = process.env.PB_TEST_URL;
const run = url && process.env.PB_ADMIN_EMAIL && process.env.PB_ADMIN_PASSWORD ? describe : describe.skip;

type Logged = { eventLog?: string[] };

run('PocketBase transactions', () => {
  let db: IDbService;
  let other: PocketBase;

  beforeAll(async () => {
    process.env.NEXT_PUBLIC_BACKEND = 'pocketbase';
    process.env.NEXT_PUBLIC_POCKETBASE_URL = url;
    process.env.PB_URL = url;
    // The extension packs' setup already loaded the client, before this backend was chosen.
    vi.resetModules();
    const { pb } = await import('./client');
    await pb.collection('_superusers').authWithPassword(process.env.PB_ADMIN_EMAIL!, process.env.PB_ADMIN_PASSWORD!);
    const { PocketbaseDbService } = await import('./PocketbaseDbService');
    db = new PocketbaseDbService();
    other = new PocketBase(url);
    other.autoCancellation(false);
    await other.collection('_superusers').authWithPassword(process.env.PB_ADMIN_EMAIL!, process.env.PB_ADMIN_PASSWORD!);
  });

  const newEvent = async () => (await other.collection('events').create({ name: 'Tx', userId: 'nobody', ended: false, eventLog: [] })).id;
  const logOf = async (eventId: string) => ((await other.collection('events').getOne(eventId)) as Logged).eventLog ?? [];

  /** A board change: reads the event's log and writes it back with one more line. */
  const addLine = (eventId: string, line: string) =>
    db.runTransaction(async (tx) => {
      const event = await tx.get<Logged>('events', eventId);
      tx.update('events', eventId, { eventLog: [...(event.data?.eventLog ?? []), line] });
    });

  it('runs a page’s overlapping transactions one after another', async () => {
    const eventId = await newEvent();
    const lines = Array.from({ length: 6 }, (_, i) => `Line ${i}`);
    await Promise.all(lines.map((line) => addLine(eventId, line)));
    expect([...(await logOf(eventId))].sort()).toEqual(lines);
  });

  it('runs a route’s transaction again when a browser writes what it read', async () => {
    const eventId = await newEvent();
    const store = await createPocketbaseServerStore();
    let runs = 0;
    await store.runTransaction(eventId, async (tx) => {
      runs++;
      const event = await tx.get<Logged>(`events/${eventId}`);
      if (runs === 1) await addLine(eventId, 'From the browser');
      tx.update(`events/${eventId}`, { eventLog: [...(event.data?.eventLog ?? []), 'From a route'] });
    });
    expect(runs).toBe(2);
    expect(await logOf(eventId)).toEqual(['From the browser', 'From a route']);
  });

  /** Signed-in dispatchers, each with the app's own client as in a browser of their own. The rules apply to them, unlike to a superuser. */
  const dispatchers = async (n: number) => {
    const all: { id: string; db: IDbService }[] = [];
    for (let i = 0; i < n; i++) {
      const email = `d${i}-${crypto.randomUUID()}@example.test`;
      const password = crypto.randomUUID();
      const { id } = await other.collection('users').create({ email, password, passwordConfirm: password, verified: true });
      vi.resetModules();
      const { pb } = await import('./client');
      await pb.collection('users').authWithPassword(email, password);
      const { PocketbaseDbService } = await import('./PocketbaseDbService');
      all.push({ id, db: new PocketbaseDbService() });
    }
    return all;
  };
  const sharedEvent = async (userId: string) => (await other.collection('events').create({ name: 'Tx', userId, ended: false, isOrgEvent: true, eventLog: [] })).id;

  it('runs again when someone else writes a document it read', async () => {
    const [mine] = await dispatchers(1);
    const eventId = await sharedEvent(mine.id);
    let runs = 0;
    await mine.db.runTransaction(async (tx) => {
      runs++;
      const event = await tx.get<Logged>('events', eventId);
      // Another dispatcher, or a server route, adds a line while this one is mid-change.
      if (runs === 1) await other.collection('events').update(eventId, { eventLog: [...(await logOf(eventId)), 'Elsewhere'] });
      tx.update('events', eventId, { eventLog: [...(event.data?.eventLog ?? []), 'Mine'] });
    });
    expect(runs).toBe(2);
    expect(await logOf(eventId)).toEqual(['Elsewhere', 'Mine']);
  });

  it('keeps every change when dispatchers save the same event at once', async () => {
    const five = await dispatchers(5);
    const eventId = await sharedEvent(five[0].id);
    const lines = five.flatMap((_, d) => Array.from({ length: 10 }, (__, i) => `${d}-${i}`));
    // About the size of 400 calls, so a save takes long enough for the others to land in the middle of it.
    const calls = ['x'.repeat(400_000)];
    await Promise.all(
      five.map(async ({ db: mine }, d) => {
        for (let i = 0; i < 10; i++) {
          await mine.runTransaction(async (tx) => {
            const event = await tx.get<Logged>('events', eventId);
            tx.update('events', eventId, { eventLog: [...(event.data?.eventLog ?? []), `${d}-${i}`], calls });
          });
        }
      }),
    );
    expect([...(await logOf(eventId))].sort()).toEqual(lines);
  }, 60_000);

  it('says so, and doesn’t try forever, when a save is refused for another reason', async () => {
    const [owner, stranger] = await dispatchers(2);
    const { id } = await other.collection('events').create({ name: 'Private', userId: owner.id, ended: false, isOrgEvent: true });
    let runs = 0;
    await expect(
      stranger.db.runTransaction(async (tx) => {
        runs++;
        await tx.get('events', id);
        tx.update('events', id, { ended: true });
      }),
    ).rejects.toMatchObject({ code: 'not-found' });
    expect(runs).toBe(1);
  });

  it('shows a transaction’s documents to others all at once', async () => {
    // Someone who sees the new line in one document finds it in the other too.
    const [first, second] = [await newEvent(), await newEvent()];
    const missing: string[] = [];
    let last: string | undefined;
    let done = false;
    const onlooker = (async () => {
      while (!done) {
        const line = (await logOf(first)).at(-1);
        if (line !== last && !(await logOf(second)).includes(line!)) missing.push(line!);
        last = line;
      }
    })();
    for (let i = 0; i < 40; i++) {
      await db.runTransaction(async (tx) => {
        const event = await tx.get<Logged>('events', second);
        const eventLog = [...(event.data?.eventLog ?? []), `Line ${i}`];
        tx.update('events', first, { eventLog });
        tx.update('events', second, { eventLog });
      });
    }
    done = true;
    await onlooker;
    expect(missing).toEqual([]);
  });

  it('saves all of a transaction or none of it', async () => {
    const eventId = await newEvent();
    await expect(
      db.runTransaction(async (tx) => {
        tx.update('events', eventId, { eventLog: ['Half'] });
        tx.update('events', 'nosuchevent0000', { eventLog: ['Half'] });
      }),
    ).rejects.toMatchObject({ code: 'not-found' });
    expect(await logOf(eventId)).toEqual([]);
  });

  it('builds each write to a document on the one before it', async () => {
    const [eventId, gone] = [await newEvent(), await newEvent()];
    await db.runTransaction(async (tx) => {
      tx.set('events', 'newevent0000001', { name: 'New', userId: 'nobody' });
      tx.update('events', eventId, { name: 'Renamed' });
      tx.update('events', eventId, { eventLog: ['Second'] });
      tx.delete('events', gone);
    });
    expect((await db.getDocument('events', gone)).exists).toBe(false);
    expect((await db.getDocument<Event>('events', 'newevent0000001')).data?.name).toBe('New');
    expect(await other.collection('events').getOne(eventId)).toMatchObject({ name: 'Renamed', eventLog: ['Second'] });
  });

  it('keeps an event’s surge history, surge settings and creation time', async () => {
    const eventId = await newEvent();
    const fields = {
      createdAt: '2026-11-30T17:00:00.000Z',
      surgeLimitPercent: 60,
      pendingTransportSurgeThreshold: 4,
      unassignedCallSurgeSeconds: 90,
      manualSurgeActive: true,
      manualSurgeStartedAt: 1_780_000_000_000,
      surgeLog: [{ startedAt: 1_779_000_000_000, endedAt: 1_779_000_600_000 }, { startedAt: 1_780_000_000_000 }],
    };
    await db.runTransaction(async (tx) => tx.update('events', eventId, fields));
    expect((await db.getDocument<Record<string, unknown>>('events', eventId)).data).toMatchObject(fields);
  });

  it('reports a setting nobody has saved at once, and only once', async () => {
    // Node has no live connection; tests/e2e/features/account-data.feature covers the first save arriving.
    vi.stubGlobal('EventSource', class { addEventListener() {} close() {} });
    const id = `unsaved${Date.now().toString(36)}`.padEnd(15, '0').slice(0, 15);
    const seen: (string | null)[] = [];
    const stop = db.subscribeToDocument<{ key: string }>('settings', id, (snap) => seen.push(snap.exists ? snap.data!.key : null));
    try {
      await vi.waitFor(() => expect(seen).toEqual([null]), 2000);
      await new Promise((r) => setTimeout(r, 500));
      expect(seen).toEqual([null]);
    } finally {
      stop();
      vi.unstubAllGlobals();
    }
  });

  it('leaves unset surge settings unset, so their defaults apply', async () => {
    const event = (await db.getDocument<Event>('events', await newEvent())).data!;
    expect([getSurgeLimitPercent(event), getPendingTransportSurgeThreshold(event), getUnassignedCallSurgeSeconds(event)]).toEqual([70, 3, 120]);
  });
});
