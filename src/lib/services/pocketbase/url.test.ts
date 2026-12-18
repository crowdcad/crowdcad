import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pocketbaseUrl, serverPocketbaseUrl } from './url';

const ORIGIN = 'https://crowdcad.example.org';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('pocketbaseUrl in the browser', () => {
  beforeEach(() => vi.stubGlobal('window', { location: { origin: ORIGIN } }));

  it('resolves a path against the page', () => {
    expect(pocketbaseUrl('/pb')).toBe(`${ORIGIN}/pb`);
    expect(pocketbaseUrl('/pb/')).toBe(`${ORIGIN}/pb`);
  });

  it('keeps a full address', () => {
    expect(pocketbaseUrl('http://192.168.1.20:8090/')).toBe('http://192.168.1.20:8090');
  });

  it('falls back to this computer', () => {
    expect(pocketbaseUrl('')).toBe('http://127.0.0.1:8090');
  });
});

describe('serverPocketbaseUrl', () => {
  it('prefers PB_URL', () => {
    vi.stubEnv('PB_URL', 'http://pocketbase:8090');
    expect(serverPocketbaseUrl('/pb')).toBe('http://pocketbase:8090');
    expect(serverPocketbaseUrl('http://10.0.0.5:8090')).toBe('http://pocketbase:8090');
  });

  it('uses a full public address without PB_URL, never a path', () => {
    vi.stubEnv('PB_URL', '');
    expect(serverPocketbaseUrl('http://10.0.0.5:8090')).toBe('http://10.0.0.5:8090');
    expect(serverPocketbaseUrl('/pb')).toBe('http://127.0.0.1:8090');
  });
});
