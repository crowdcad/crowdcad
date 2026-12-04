/**
 * The browser's PocketBase transactions against a real PocketBase: overlapping ones in one page, and a
 * write from elsewhere between a transaction's read and its write, lose nothing. Skipped unless
 * PB_TEST_URL, PB_ADMIN_EMAIL and PB_ADMIN_PASSWORD are set; run it on a scratch instance with
 * npm run test:pocketbase.
 */
import PocketBase from 'pocketbase';
import { beforeAll, describe, expect, it, vi } from 'vitest';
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

  it('runs again when someone else writes a document it read', async () => {
    const eventId = await newEvent();
    let runs = 0;
    await db.runTransaction(async (tx) => {
      runs++;
      const event = await tx.get<Logged>('events', eventId);
      // Another dispatcher, or a server route, adds a line while this one is mid-change.
      if (runs === 1) await other.collection('events').update(eventId, { eventLog: [...(await logOf(eventId)), 'Elsewhere'] });
      tx.update('events', eventId, { eventLog: [...(event.data?.eventLog ?? []), 'Mine'] });
    });
    expect(runs).toBe(2);
    expect(await logOf(eventId)).toEqual(['Elsewhere', 'Mine']);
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
});
