import type { Event } from '@/app/types';
import { patched, type PatchOp } from './eventPatch';

export { isConnectionError, withTimeout } from './connection';

/**
 * The dispatch board's changes made while it couldn't reach the server, kept in this browser until they're sent
 * (oldest first) once it can. Kept per event, so a reload, or reopening the event later on this computer, still
 * sends them. Phones have an outbox of their own.
 *
 * Each change has its own storage key. Two tabs on one event then add and remove without touching each other's,
 * which one shared list couldn't promise.
 */
export interface DispatchOutboxItem {
  id: string;
  /** Epoch ms, and the order changes are sent in: nextCreatedAt keeps it increasing. */
  createdAt: number;
  ops: PatchOp[];
}

/** A change the server turned down when it was finally sent, kept so nothing typed is ever silently gone. */
export interface RefusedChange extends DispatchOutboxItem {
  reason: string;
  refusedAt: number;
}

const WAITING = (eventId: string) => `ccad-dispatch-change:${eventId}:`;
const REFUSED = (eventId: string) => `ccad-dispatch-refused:${eventId}:`;
/** Where versions up to 1.8.1 kept each list, whole. */
const OLD_WAITING = (eventId: string) => `ccad-dispatch-outbox:${eventId}`;
const OLD_REFUSED = (eventId: string) => `ccad-dispatch-outbox-refused:${eventId}`;

const isItem = (i: unknown): i is DispatchOutboxItem =>
  !!i && typeof i === 'object' && typeof (i as DispatchOutboxItem).id === 'string' && Array.isArray((i as DispatchOutboxItem).ops);

function parse(raw: string | null): unknown {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function put(prefix: string, item: DispatchOutboxItem): boolean {
  try {
    const store = globalThis.localStorage;
    if (!store) return false;
    store.setItem(prefix + item.id, JSON.stringify(item));
    return true;
  } catch {
    // Full or blocked storage.
    return false;
  }
}

function drop(prefix: string, id: string) {
  try {
    globalThis.localStorage?.removeItem(prefix + id);
  } catch {
    // Blocked storage held nothing to remove.
  }
}

function all<T extends DispatchOutboxItem>(prefix: string): T[] {
  try {
    const store = globalThis.localStorage;
    if (!store) return [];
    const out: T[] = [];
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (!key?.startsWith(prefix)) continue;
      const item = parse(store.getItem(key));
      if (isItem(item)) out.push(item as T);
    }
    return out.sort((a, b) => a.createdAt - b.createdAt);
  } catch {
    return [];
  }
}

/** Splits a list kept whole by an older version into one key per change; it goes only once every one is stored. */
function moveOld(oldKey: string, prefix: string, extra: object = {}) {
  try {
    const list = parse(globalThis.localStorage?.getItem(oldKey) ?? null);
    if (!Array.isArray(list)) return;
    if (list.filter(isItem).every((i) => put(prefix, { ...extra, ...i }))) globalThis.localStorage?.removeItem(oldKey);
  } catch {
    // Left where it is, for the next load.
  }
}

export function loadOutbox(eventId: string): DispatchOutboxItem[] {
  moveOld(OLD_WAITING(eventId), WAITING(eventId));
  return all(WAITING(eventId));
}

/** False when this browser couldn't keep it (storage full or blocked): it then lives only in the open tab. */
export const storeWaiting = (eventId: string, item: DispatchOutboxItem): boolean => put(WAITING(eventId), item);
export const removeWaiting = (eventId: string, id: string) => drop(WAITING(eventId), id);

export function loadRefused(eventId: string): RefusedChange[] {
  moveOld(OLD_REFUSED(eventId), REFUSED(eventId), { reason: 'The server turned it down.', refusedAt: 0 });
  return all(REFUSED(eventId));
}
export const storeRefused = (eventId: string, item: RefusedChange): boolean => put(REFUSED(eventId), item);
export const removeRefused = (eventId: string, id: string) => drop(REFUSED(eventId), id);

/** How many changes wait on this computer, for every event. */
export function countAllWaiting(): number {
  try {
    const store = globalThis.localStorage;
    let n = 0;
    for (let i = 0; i < store.length; i++) if (store.key(i)?.startsWith('ccad-dispatch-change:')) n++;
    return n;
  } catch {
    return 0;
  }
}

/** Whether a storage key belongs to this event's changes (another tab touched them). */
export const isOutboxKey = (eventId: string, key: string | null): boolean =>
  key === null || key.startsWith(WAITING(eventId)) || key.startsWith(REFUSED(eventId));

/** A time for a new change that is after every one already waiting, whatever the clock did. */
export const nextCreatedAt = (items: readonly DispatchOutboxItem[], now: number = Date.now()): number =>
  items.reduce((t, i) => Math.max(t, i.createdAt + 1), now);

/** The event as this computer sees it: the server's copy with every change still waiting applied on top. */
export function withPending(event: Event, items: readonly DispatchOutboxItem[]): Event {
  return items.reduce((e, item) => patched(e, item.ops), event);
}

/**
 * Whether the server refused a write because the event would pass its size limit (src/lib/eventSize.ts). Firestore says
 * so only in words, which differ between the cloud, its emulator, and one text too long by itself.
 */
export function isTooLarge(error: unknown): boolean {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  return code === 'too-large' || (typeof message === 'string' && /exceeds the maximum allowed size|maximum entity size|is longer than \d+ bytes|too large/i.test(message));
}

/** Why the server turned a change down, in words. */
export function refusalReason(error: unknown): string {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  if (code === 'permission-denied' || code === 'pocketbase/403') return "This account isn't allowed to change this event any more.";
  if (code === 'not-found' || message === 'Event does not exist') return 'The event was deleted.';
  if (isTooLarge(error)) return 'This event is full. Start another event for new calls.';
  return typeof message === 'string' && message ? `The server said: ${message}` : 'The server turned it down.';
}
