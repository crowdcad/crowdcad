import type { Event } from '@/app/types';
import { forgetImages } from './appCopy';

/**
 * A copy of each event opened on this computer, so its board opens again with no connection
 * (docs/COMPLIANCE.md, "What stays on the computer"). Kept in IndexedDB, per account, for up to SAVED_DAYS days;
 * signing out deletes them, and so does the end of the event.
 *
 * Copies are encrypted with a key this browser won't hand to a page or an export. That keeps patient details out of
 * a file search or a backup's index; it isn't disk encryption, since the key sits in the same browser profile.
 */
const DB_NAME = 'ccad-offline';
const EVENTS = 'events';
const KEYS = 'keys';
export const SAVED_DAYS = 7;

interface StoredEvent {
  id: string;
  uid: string;
  name: string;
  savedAt: number;
  iv: Uint8Array;
  data: ArrayBuffer;
}

export interface SavedEventInfo {
  id: string;
  name: string;
  savedAt: number;
}

const asPromise = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Browser storage failed.'));
  });

let opening: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  if (!opening) {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(EVENTS, { keyPath: 'id' });
      request.result.createObjectStore(KEYS);
    };
    opening = asPromise(request).then((db) => {
      db.onclose = () => (opening = null);
      return db;
    });
    opening.catch(() => (opening = null));
  }
  return opening;
}

const store = async (name: string, mode: IDBTransactionMode) => (await open()).transaction(name, mode).objectStore(name);

/** Saving needs the browser's crypto, which a plain-HTTP address doesn't have (nor could it reload offline). */
export const canSaveEvents = (): boolean => typeof indexedDB !== 'undefined' && !!globalThis.crypto?.subtle;

let key: Promise<CryptoKey> | null = null;
function encryptionKey(): Promise<CryptoKey> {
  key ??= (async () => {
    const made = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    // Another tab may have stored one first: `add` then fails, and its key is the one to use.
    await asPromise((await store(KEYS, 'readwrite')).add(made, 'events')).catch(() => undefined);
    return (await asPromise((await store(KEYS, 'readonly')).get('events'))) as CryptoKey;
  })();
  key.catch(() => (key = null));
  return key;
}

const fresh = (e: { savedAt: number }, now: number) => now - e.savedAt < SAVED_DAYS * 24 * 60 * 60_000;

/** Saves the server's copy of an event. Throws when this browser can't keep it. */
export async function saveEvent(event: Event, eventId: string, uid: string, now = Date.now()): Promise<void> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await encryptionKey(), new TextEncoder().encode(JSON.stringify(event)));
  const stored: StoredEvent = { id: eventId, uid, name: event.name ?? '', savedAt: now, iv, data };
  await asPromise((await store(EVENTS, 'readwrite')).put(stored));
}

export async function loadSavedEvent(eventId: string, uid: string, now = Date.now()): Promise<{ event: Event; savedAt: number } | null> {
  if (!canSaveEvents()) return null;
  const stored = (await asPromise((await store(EVENTS, 'readonly')).get(eventId))) as StoredEvent | undefined;
  if (!stored || stored.uid !== uid || !fresh(stored, now)) return null;
  const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: stored.iv as BufferSource }, await encryptionKey(), stored.data);
  return { event: JSON.parse(new TextDecoder().decode(data)) as Event, savedAt: stored.savedAt };
}

export async function listSavedEvents(uid: string, now = Date.now()): Promise<SavedEventInfo[]> {
  if (!canSaveEvents()) return [];
  const all = (await asPromise((await store(EVENTS, 'readonly')).getAll())) as StoredEvent[];
  return all.filter((e) => e.uid === uid && fresh(e, now)).map(({ id, name, savedAt }) => ({ id, name, savedAt })).sort((a, b) => b.savedAt - a.savedAt);
}

export async function forgetSavedEvent(eventId: string): Promise<void> {
  if (!canSaveEvents()) return;
  await asPromise((await store(EVENTS, 'readwrite')).delete(eventId));
  // Venue images go with the last event that could need them.
  if (!(await asPromise((await store(EVENTS, 'readonly')).count()))) await forgetImages();
}

/** Deletes copies that are too old or belong to another account (every one, with no account). */
export async function pruneSavedEvents(uid: string | null, now = Date.now()): Promise<void> {
  if (!canSaveEvents()) return;
  const all = (await asPromise((await store(EVENTS, 'readonly')).getAll())) as StoredEvent[];
  for (const e of all) if (e.uid !== uid || !fresh(e, now)) await forgetSavedEvent(e.id);
}
