import type { Event } from '@/app/types';

/**
 * How full an event is. Firestore keeps an event as one document of at most 1 MiB. PocketBase keeps its calls, teams
 * and so on as separate fields, each with that same limit, so there the fullest field is what counts. Past the limit
 * the server refuses anything that makes the event bigger.
 */
export const EVENT_SIZE_LIMIT = 1_048_576;
/** Shares of the limit an admin is warned at. */
export const EVENT_SIZE_LARGE = 0.6;
export const EVENT_SIZE_ALMOST_FULL = 0.8;

export interface EventSize {
  bytes: number;
  /** Of the limit, 0 to 1 (over 1: past it). */
  share: number;
}

/** Bytes of `s` as UTF-8, without making a copy of it. */
export function utf8Length(s: string): number {
  let n = s.length;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) continue;
    // Half of a surrogate pair is two of its four bytes.
    n += c < 0x800 || (c >= 0xd800 && c <= 0xdfff) ? 1 : 2;
  }
  return n;
}

/**
 * A value's size by Firestore's published rules (firebase.google.com/docs/firestore/storage-size). A map is counted
 * like a document, with its 32 bytes; the emulator doesn't count those, so this may be up to a third high, never low.
 */
function firestoreBytes(value: unknown): number {
  if (value === null || typeof value === 'boolean') return 1;
  if (typeof value === 'number') return 8;
  if (typeof value === 'string') return utf8Length(value) + 1;
  if (Array.isArray(value)) return value.reduce<number>((n, v) => n + firestoreBytes(v), 0);
  if (typeof value !== 'object') return 0;
  let n = 32;
  for (const [k, v] of Object.entries(value)) if (v !== undefined) n += utf8Length(k) + 1 + firestoreBytes(v);
  return n;
}

/** The size of an event as the server holds it (without what extension packs keep beside it). */
export function eventSize(stored: Event, pocketbase: boolean): EventSize {
  const bytes = pocketbase
    ? Math.max(0, ...Object.values(stored).map((v) => (v && typeof v === 'object' ? utf8Length(JSON.stringify(v)) : 0)))
    : firestoreBytes(stored);
  return { bytes, share: bytes / EVENT_SIZE_LIMIT };
}
