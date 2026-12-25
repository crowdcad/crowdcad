import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Event } from '@/app/types';
import {
  isOutboxKey, loadOutbox, loadRefused, nextCreatedAt, refusalReason, removeWaiting, storeRefused, storeWaiting,
} from './dispatchOutbox';
import { isConnectionError } from './connection';
import { describeChange } from './describeChange';
import { orphanedOps, type PatchOp } from './eventPatch';
import { checkPin, hasPin, allowPinAgain, setPin, PIN_TRIES } from './offlinePin';
import { withSendLock } from './sendLock';

/** localStorage as a browser has it, with an optional limit on how many keys fit. */
class FakeStorage {
  data = new Map<string, string>();
  limit = Infinity;
  get length() { return this.data.size; }
  key(i: number) { return [...this.data.keys()][i] ?? null; }
  getItem(k: string) { return this.data.get(k) ?? null; }
  removeItem(k: string) { this.data.delete(k); }
  setItem(k: string, v: string) {
    if (!this.data.has(k) && this.data.size >= this.limit) throw new Error('QuotaExceededError');
    this.data.set(k, v);
  }
}

let storage: FakeStorage;
beforeEach(() => {
  storage = new FakeStorage();
  vi.stubGlobal('localStorage', storage);
});
afterEach(() => vi.unstubAllGlobals());

const item = (id: string, createdAt: number) => ({ id, createdAt, ops: [{ op: 'set', key: 'name', value: id }] as PatchOp[] });

describe('waiting changes', () => {
  it("keeps both tabs' changes, in the order they were made", () => {
    // Each tab loaded an empty list, then added its own.
    expect(loadOutbox('e')).toEqual([]);
    storeWaiting('e', item('tab-b', 2));
    storeWaiting('e', item('tab-a', 1));
    expect(loadOutbox('e').map((i) => i.id)).toEqual(['tab-a', 'tab-b']);
    removeWaiting('e', 'tab-a');
    expect(loadOutbox('e').map((i) => i.id)).toEqual(['tab-b']);
    expect(loadOutbox('other')).toEqual([]);
  });

  it('says when a change could not be stored', () => {
    storage.limit = 0;
    expect(storeWaiting('e', item('a', 1))).toBe(false);
    expect(storeRefused('e', { ...item('a', 1), reason: 'x', refusedAt: 1 })).toBe(false);
  });

  it('moves lists kept by older versions, once', () => {
    storage.setItem('ccad-dispatch-outbox:e', JSON.stringify([item('a', 1), item('b', 2)]));
    storage.setItem('ccad-dispatch-outbox-refused:e', JSON.stringify([item('c', 3)]));
    expect(loadOutbox('e').map((i) => i.id)).toEqual(['a', 'b']);
    expect(loadRefused('e')).toMatchObject([{ id: 'c', reason: 'The server turned it down.' }]);
    expect(storage.getItem('ccad-dispatch-outbox:e')).toBeNull();
    removeWaiting('e', 'a');
    expect(loadOutbox('e').map((i) => i.id)).toEqual(['b']);
  });

  it('keeps an old list whole while there is no room to move it', () => {
    storage.setItem('ccad-dispatch-outbox:e', JSON.stringify([item('a', 1), item('b', 2)]));
    storage.limit = 2;
    loadOutbox('e');
    expect(storage.getItem('ccad-dispatch-outbox:e')).not.toBeNull();
  });

  it('orders a new change last even if the clock went back', () => {
    expect(nextCreatedAt([item('a', 500)], 100)).toBe(501);
    expect(nextCreatedAt([], 100)).toBe(100);
  });

  it('knows its own keys from other events and other data', () => {
    expect(isOutboxKey('e', 'ccad-dispatch-change:e:1')).toBe(true);
    expect(isOutboxKey('e', 'ccad-dispatch-change:e2:1')).toBe(false);
    expect(isOutboxKey('e', null)).toBe(true);
  });
});

describe('isConnectionError', () => {
  it('waits for a server that is down behind a proxy, and reports what the server refused', () => {
    for (const s of [0, 429, 502, 503, 504]) expect(isConnectionError({ code: `pocketbase/${s}`, message: 'x' })).toBe(true);
    for (const code of ['pocketbase/400', 'pocketbase/500', 'permission-denied', 'not-found']) expect(isConnectionError({ code, message: 'x' })).toBe(false);
  });
  it('gives refusals a reason', () => {
    expect(refusalReason({ code: 'permission-denied' })).toMatch(/allowed/);
    expect(refusalReason(new Error('Event does not exist'))).toBe('The event was deleted.');
    for (const full of [
      { code: 'too-large' },
      { code: 'invalid-argument', message: "Document 'projects/p/databases/(default)/documents/events/e' cannot be written because its size (1,058,433 bytes) exceeds the maximum allowed size of 1,048,576 bytes." },
      { code: 'invalid-argument', message: '3 INVALID_ARGUMENT: maximum entity size is 1048576 bytes' },
      { code: 'invalid-argument', message: 'The value of property "calls" is longer than 1048487 bytes.' },
    ]) expect(refusalReason(full)).toMatch(/full/);
    expect(refusalReason(undefined)).toBe('The server turned it down.');
  });
});

const event = {
  id: 'e',
  calls: [{ id: 'c1', order: 4 }],
  staff: [{ id: 't1', team: 'Medic 1' }],
} as unknown as Event;

describe('orphanedOps and describeChange', () => {
  it('finds changes to a call someone deleted, not ones to a call made offline', () => {
    const gone: PatchOp = { op: 'fields', key: 'calls', id: 'gone', fields: { notes: 'x' } };
    const ops: PatchOp[] = [
      gone,
      { op: 'fields', key: 'calls', id: 'c1', fields: { notes: 'y' } },
      { op: 'insert', key: 'calls', id: 'new', value: { id: 'new', order: 5 } },
      { op: 'append', key: 'calls', id: 'new', entries: [{ message: 'z' }] },
      { op: 'append', key: 'eventLog', entries: [{ message: 'z' }] },
    ];
    expect(orphanedOps(event, ops)).toEqual([gone]);
  });

  it('says what was typed', () => {
    const lines = describeChange([
      { op: 'insert', key: 'calls', id: 'n', value: { id: 'n', order: 5, location: 'Gate 2', chiefComplaint: 'Dizzy' } },
      { op: 'fields', key: 'calls', id: 'c1', fields: { notes: 'by the stairs', status: 'Pending' } },
      { op: 'append', key: 'calls', id: 'c1', entries: [{ message: '0901 - moved' }] },
    ], event);
    expect(lines).toEqual(['Call 5: added, Gate 2, Dizzy', 'Call 4: notes: by the stairs; 0901 - moved']);
  });
});

describe('withSendLock without Web Locks', () => {
  beforeEach(() => vi.stubGlobal('navigator', {}));
  it('lets one tab send at a time, and frees the lock after a failure', async () => {
    let release = () => {};
    const first = withSendLock('e', () => new Promise<void>((r) => { release = r; }), 'a');
    expect(await withSendLock('e', async () => {}, 'b')).toBe(false);
    release();
    expect(await first).toBe(true);
    await expect(withSendLock('e', async () => { throw new Error('x'); }, 'a')).rejects.toThrow('x');
    expect(await withSendLock('e', async () => {}, 'b')).toBe(true);
  });
});

describe('offline PIN', () => {
  it('unlocks with the right PIN only, and stops after too many wrong ones', async () => {
    await expect(setPin('u', '1234', 10)).rejects.toThrow();
    await setPin('u', '246810', 10);
    expect([...storage.data.values()].join()).not.toContain('246810');
    expect(hasPin('u')).toBe(true);
    expect(hasPin('other')).toBe(false);
    expect(await checkPin('u', '000000')).toBe('wrong');
    expect(await checkPin('u', '246810')).toBe('ok');
    for (let i = 1; i < PIN_TRIES; i++) expect(await checkPin('u', '000000')).toBe('wrong');
    expect(await checkPin('u', '000000')).toBe('spent');
    expect(await checkPin('u', '246810')).toBe('spent');
    expect(hasPin('u')).toBe(false);
    allowPinAgain('u');
    expect(await checkPin('u', '246810')).toBe('ok');
  });
});
