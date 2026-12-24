import { assert } from '@/lib/assert';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

/** A random string from `alphabet` (no look-alike characters by default), uniformly distributed. */
export function randomString(length: number, alphabet = ALPHABET): string {
  assert(() => Number.isInteger(length) && length >= 0, 'a random string needs a whole length');
  assert(() => alphabet.length > 0 && alphabet.length <= 256, 'an alphabet has 1 to 256 characters');
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  // Rejection sampling keeps the distribution uniform.
  let out = '';
  let i = 0;
  const limit = 256 - (256 % alphabet.length);
  while (out.length < length) {
    if (i >= bytes.length) {
      globalThis.crypto.getRandomValues(bytes);
      i = 0;
    }
    const b = bytes[i++]!;
    if (b < limit) out += alphabet[b % alphabet.length];
  }
  return out;
}
