import { createHmac, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
// The PocketBase server's own code: plain JavaScript with no types.
import totp from '../../pb_hooks/two-step/totp.js';

const { codeAt, matchStep } = totp as {
  codeAt: (secret: string, step: number) => string;
  matchStep: (secret: string, code: string, nowMs: number, lastStep: number) => number | null;
};

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const base32 = (bytes: Buffer) => {
  const bits = [...bytes].map((b) => b.toString(2).padStart(8, '0')).join('');
  return (bits.match(/.{1,5}/g) ?? []).map((b) => BASE32[parseInt(b.padEnd(5, '0'), 2)]).join('');
};
/** The same code worked out with Node's crypto. */
const reference = (key: Buffer, step: number) => {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', key).update(counter).digest();
  return String((mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0');
};

describe('authenticator app codes on PocketBase (pb_hooks/two-step/totp.js)', () => {
  // "12345678901234567890", the key both RFCs use.
  const key = Buffer.from('12345678901234567890');
  const secret = base32(key);

  it("gives RFC 6238's codes", () => {
    const vectors: [number, string][] = [
      [59, '287082'],
      [1111111109, '081804'],
      [1111111111, '050471'],
      [1234567890, '005924'],
      [2000000000, '279037'],
      [20000000000, '353130'],
    ];
    for (const [seconds, code] of vectors) expect(codeAt(secret, Math.floor(seconds / 30))).toBe(code);
  });

  it("agrees with Node's crypto for any key, including ones longer than a hash block", () => {
    for (const length of [10, 20, 32, 64, 65, 100]) {
      for (let i = 0; i < 20; i++) {
        const k = randomBytes(length);
        const step = randomBytes(4).readUInt32BE();
        expect(codeAt(base32(k), step)).toBe(reference(k, step));
      }
    }
  });

  it('accepts one step either side, and never a step already used', () => {
    const at = 1_900_000_000_000;
    const step = Math.floor(at / 30_000);
    for (const drift of [-1, 0, 1]) expect(matchStep(secret, codeAt(secret, step + drift), at, 0)).toBe(step + drift);
    for (const drift of [-2, 2]) expect(matchStep(secret, codeAt(secret, step + drift), at, 0)).toBeNull();
    expect(matchStep(secret, codeAt(secret, step), at, step)).toBeNull();
    expect(matchStep(secret, codeAt(secret, step + 1), at, step)).toBe(step + 1);
  });
});
