/**
 * The browser's PocketBase transactions against a real PocketBase: overlapping ones in one page, and a
 * write from elsewhere between a transaction's read and its write, lose nothing. Skipped unless
 * PB_TEST_URL, PB_ADMIN_EMAIL and PB_ADMIN_PASSWORD are set; run it on a scratch instance with
 * npm run test:pocketbase.
 */
import PocketBase from 'pocketbase';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { IDbService } from '../IDbService';
import { pbDocRef } from './docPaths';
import { createPocketbaseServerStore } from '@/lib/server/pocketbaseServerStore';

const url = process.env.PB_TEST_URL;
const run = url && process.env.PB_ADMIN_EMAIL && process.env.PB_ADMIN_PASSWORD ? describe : describe.skip;

run('PocketBase transactions', () => {
  let db: IDbService;
  let other: PocketBase;
  let eventId: string;
  const notesPath = () => `events/${eventId}/notes`;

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
    eventId = (await other.collection('events').create({ name: 'Tx', userId: 'nobody', ended: false })).id;
    await db.setDocument(notesPath(), 'board', { items: [] });
  });

  const addItem = (name: string) =>
    db.runTransaction(async (tx) => {
      const board = await tx.get<{ items: string[] }>(notesPath(), 'board');
      tx.set(notesPath(), 'board', { items: [...(board.data?.items ?? []), name] });
    });

  it('runs a page’s overlapping transactions one after another', async () => {
    const names = Array.from({ length: 6 }, (_, i) => `Item ${i}`);
    await Promise.all(names.map(addItem));
    const board = await db.getDocument<{ items: string[] }>(notesPath(), 'board');
    expect([...(board.data?.items ?? [])].sort()).toEqual(names);
  });

  it('runs again when someone else writes a document it read', async () => {
    const ref = pbDocRef(notesPath(), 'board');
    let runs = 0;
    await db.runTransaction(async (tx) => {
      runs++;
      const board = await tx.get<{ items: string[] }>(notesPath(), 'board');
      if (runs === 1) {
        // Another dispatcher, or a server route, adds an item while this one is mid-change.
        const current = (await other.collection('event_docs').getOne(ref.id)).data as { items: string[] };
        await other.collection('event_docs').update(ref.id, { data: { items: [...current.items, 'Elsewhere'] } });
      }
      tx.set(notesPath(), 'board', { items: [...(board.data?.items ?? []), 'Mine'] });
    });
    expect(runs).toBe(2);
    const board = await db.getDocument<{ items: string[] }>(notesPath(), 'board');
    expect(board.data?.items).toEqual(expect.arrayContaining(['Elsewhere', 'Mine']));
  });

  it('runs an event field’s change again when the event changed under it', async () => {
    let runs = 0;
    await db.runTransaction(async (tx) => {
      runs++;
      await tx.get('events', eventId);
      if (runs === 1) await other.collection('events').update(eventId, { name: 'Renamed elsewhere' });
      tx.update('events', eventId, { status: 'ok' });
    });
    expect(runs).toBe(2);
  });

  it('runs a route’s transaction again when a browser writes what it read', async () => {
    const store = await createPocketbaseServerStore();
    const path = `${notesPath()}/board`;
    let runs = 0;
    await store.runTransaction(eventId, async (tx) => {
      runs++;
      const board = await tx.get<{ items: string[] }>(path);
      if (runs === 1) await addItem('From the browser');
      tx.set(path, { items: [...(board.data?.items ?? []), 'From a route'] });
    });
    expect(runs).toBe(2);
    const board = await db.getDocument<{ items: string[] }>(notesPath(), 'board');
    expect(board.data?.items).toEqual(expect.arrayContaining(['From the browser', 'From a route']));
  });
});
