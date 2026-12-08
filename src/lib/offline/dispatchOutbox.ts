import type { Event } from '@/app/types';
import { patched, type PatchOp } from './eventPatch';

/**
 * The dispatch board's changes made while it couldn't reach the server, kept in this browser until they're sent
 * (oldest first) once it can. Kept per event, so a reload, or reopening the event later on this computer, still
 * sends them. Phones have an outbox of their own.
 */
export interface DispatchOutboxItem {
  id: string;
  createdAt: number;
  ops: PatchOp[];
}

const KEY = (eventId: string) => `ccad-dispatch-outbox:${eventId}`;
/** Changes the server refused when they were finally sent, kept so nothing typed is ever silently gone. */
const REFUSED_KEY = (eventId: string) => `ccad-dispatch-outbox-refused:${eventId}`;

function read(key: string): DispatchOutboxItem[] {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    const items = raw ? JSON.parse(raw) : [];
    return Array.isArray(items) ? items.filter((i) => i && typeof i.id === 'string' && Array.isArray(i.ops)) : [];
  } catch {
    return [];
  }
}

function write(key: string, items: DispatchOutboxItem[]) {
  try {
    if (items.length) globalThis.localStorage?.setItem(key, JSON.stringify(items));
    else globalThis.localStorage?.removeItem(key);
  } catch {
    // Full or private storage: the page's own copy still sends while the tab stays open.
  }
}

export const loadOutbox = (eventId: string) => read(KEY(eventId));
export const saveOutbox = (eventId: string, items: DispatchOutboxItem[]) => write(KEY(eventId), items);
export const loadRefused = (eventId: string) => read(REFUSED_KEY(eventId));
export function keepRefused(eventId: string, item: DispatchOutboxItem) {
  write(REFUSED_KEY(eventId), [...read(REFUSED_KEY(eventId)), item]);
}

/** The event as this computer sees it: the server's copy with every change still waiting applied on top. */
export function withPending(event: Event, items: DispatchOutboxItem[]): Event {
  return items.reduce((e, item) => patched(e, item.ops), event);
}

/**
 * Whether a failed write failed because the server couldn't be reached (so it should wait and be sent again),
 * rather than because it was refused.
 */
export function isConnectionError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (!error || typeof error !== 'object') return false;
  const { code, message, name } = error as { code?: unknown; message?: unknown; name?: unknown };
  if (name === 'OfflineTimeout') return true;
  if (typeof code === 'string' && ['unavailable', 'deadline-exceeded', 'pocketbase/0', 'failed-precondition'].includes(code)) {
    // failed-precondition is Firestore's "client is offline" for a transaction's read.
    return code !== 'failed-precondition' || /offline/i.test(String(message));
  }
  return typeof message === 'string' && /offline|network|failed to fetch|load failed|timed? ?out/i.test(message);
}

/** Rejects with an OfflineTimeout once `ms` pass, so a write the network swallowed doesn't hang the board. */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error('Timed out reaching the server.');
      error.name = 'OfflineTimeout';
      reject(error);
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
