/**
 * Authenticator app codes (TOTP, RFC 6238): HMAC-SHA1, 6 digits, 30 seconds, which is what every authenticator
 * app supports. Plain JavaScript with no imports, because PocketBase's hook engine has no HMAC-SHA1 of its own and
 * no Node modules. Tested against the RFCs' own values in src/lib/twoStepHook.test.ts.
 */
const STEP_SECONDS = 30;
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Decode(text) {
  const out = [];
  let bits = 0;
  let value = 0;
  for (const ch of String(text).toUpperCase().replace(/[\s=]/g, '')) {
    const i = BASE32.indexOf(ch);
    if (i < 0) throw new Error('Not a base32 key.');
    value = ((value << 5) | i) & 0xfff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((value >>> bits) & 0xff);
    }
  }
  return out;
}

const rotl = (x, n) => (x << n) | (x >>> (32 - n));

/** SHA-1 of an array of bytes, as an array of bytes. */
function sha1(bytes) {
  const msg = bytes.slice();
  const bitLength = bytes.length * 8;
  msg.push(0x80);
  while (msg.length % 64 !== 56) msg.push(0);
  // The top 32 bits of the length: always 0 for anything this short.
  msg.push(0, 0, 0, 0, (bitLength >>> 24) & 0xff, (bitLength >>> 16) & 0xff, (bitLength >>> 8) & 0xff, bitLength & 0xff);

  let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
  const w = [];
  for (let at = 0; at < msg.length; at += 64) {
    for (let i = 0; i < 16; i++) {
      const p = at + i * 4;
      w[i] = (msg[p] << 24) | (msg[p + 1] << 16) | (msg[p + 2] << 8) | msg[p + 3];
    }
    for (let i = 16; i < 80; i++) w[i] = rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    let a = h0, b = h1, c = h2, d = h3, e = h4;
    for (let i = 0; i < 80; i++) {
      let f, k;
      if (i < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
      else if (i < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
      else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
      else { f = b ^ c ^ d; k = 0xca62c1d6; }
      const t = (rotl(a, 5) + f + e + k + w[i]) | 0;
      e = d; d = c; c = rotl(b, 30); b = a; a = t;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0;
  }
  const out = [];
  for (const h of [h0, h1, h2, h3, h4]) out.push((h >>> 24) & 0xff, (h >>> 16) & 0xff, (h >>> 8) & 0xff, h & 0xff);
  return out;
}

function hmacSha1(key, message) {
  let k = key.length > 64 ? sha1(key) : key.slice();
  while (k.length < 64) k.push(0);
  return sha1(k.map((b) => b ^ 0x5c).concat(sha1(k.map((b) => b ^ 0x36).concat(message))));
}

/** The code for one 30-second step. */
function codeAt(secret, step) {
  // Eight bytes, high ones first. The top four stay 0 until the step passes 32 bits, some 4,000 years from now.
  const counter = [0, 0, 0, 0, (step >>> 24) & 0xff, (step >>> 16) & 0xff, (step >>> 8) & 0xff, step & 0xff];
  const mac = hmacSha1(base32Decode(secret), counter);
  const at = mac[19] & 0xf;
  const value = ((mac[at] & 0x7f) << 24) | (mac[at + 1] << 16) | (mac[at + 2] << 8) | mac[at + 3];
  return String(value % 1000000).padStart(6, '0');
}

/**
 * The step a code belongs to, or null when it's wrong. Accepts one step either side for phone clocks that drift,
 * and never a step at or before `lastStep`, so a code works once.
 */
function matchStep(secret, code, nowMs, lastStep) {
  const current = Math.floor(nowMs / 1000 / STEP_SECONDS);
  let found = null;
  for (let step = current - 1; step <= current + 1; step++) {
    if (codeAt(secret, step) === code && step > lastStep) found = step;
  }
  return found;
}

module.exports = { codeAt, matchStep, STEP_SECONDS };
