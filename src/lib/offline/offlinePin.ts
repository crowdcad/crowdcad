/**
 * A PIN that unlocks this browser while the server can't check a password (src/components/layout/idlelock.tsx).
 * Each person sets their own, on this browser only, after entering their password; with the server reachable the
 * lock always asks for the password. Only a salted, slow hash is stored, and it needs the browser's crypto, which a
 * plain-HTTP address doesn't have. Like the lock itself, it stops someone walking up to the screen, not someone who
 * takes the computer apart.
 */
const KEY = (uid: string) => `ccad-offline-pin:${uid}`;
const ITERATIONS = 600_000;
export const PIN_TRIES = 5;

interface StoredPin {
  salt: string;
  hash: string;
  iterations: number;
  /** Wrong tries since the last right one. */
  wrong: number;
}

export type PinResult = 'ok' | 'wrong' | 'spent';

export const pinSupported = (): boolean => !!globalThis.crypto?.subtle;
export const validPin = (pin: string): boolean => /^\d{6,12}$/.test(pin);

const toHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

async function hashPin(pin: string, salt: string, iterations: number): Promise<string> {
  const text = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', text.encode(pin), 'PBKDF2', false, ['deriveBits']);
  return toHex(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: text.encode(salt), iterations }, key, 256)));
}

function read(uid: string): StoredPin | null {
  try {
    const stored = JSON.parse(globalThis.localStorage?.getItem(KEY(uid)) ?? 'null') as StoredPin | null;
    return stored?.hash && stored.salt ? stored : null;
  } catch {
    return null;
  }
}

/** Throws when this browser can't store it. */
export async function setPin(uid: string, pin: string, iterations = ITERATIONS): Promise<void> {
  if (!validPin(pin)) throw new Error('Use 6 to 12 digits.');
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  const stored: StoredPin = { salt, hash: await hashPin(pin, salt, iterations), iterations, wrong: 0 };
  globalThis.localStorage.setItem(KEY(uid), JSON.stringify(stored));
}

export function clearPin(uid: string): void {
  try {
    globalThis.localStorage?.removeItem(KEY(uid));
  } catch {
    // Blocked storage held none.
  }
}

/** Whether a PIN could unlock this browser now: one is set, and its tries aren't used up. */
export function hasPin(uid: string | undefined): boolean {
  const stored = uid && pinSupported() ? read(uid) : null;
  return !!stored && stored.wrong < PIN_TRIES;
}

/** Checks a PIN. After PIN_TRIES wrong ones it stops working until a password unlock (allowPinAgain). */
export async function checkPin(uid: string, pin: string): Promise<PinResult> {
  const stored = read(uid);
  if (!stored || stored.wrong >= PIN_TRIES) return 'spent';
  // Counted before checking, so closing the page mid-check doesn't give the try back. Can't count it: don't allow it.
  try {
    globalThis.localStorage.setItem(KEY(uid), JSON.stringify({ ...stored, wrong: stored.wrong + 1 }));
  } catch {
    return 'spent';
  }
  if ((await hashPin(pin, stored.salt, stored.iterations)) === stored.hash) {
    allowPinAgain(uid);
    return 'ok';
  }
  return stored.wrong + 1 >= PIN_TRIES ? 'spent' : 'wrong';
}

/** Clears the count of wrong tries. */
export function allowPinAgain(uid: string): void {
  const stored = read(uid);
  if (!stored?.wrong) return;
  try {
    globalThis.localStorage.setItem(KEY(uid), JSON.stringify({ ...stored, wrong: 0 }));
  } catch {
    // It stays used up until the next password unlock.
  }
}
