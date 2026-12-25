import { beforeEach, describe, expect, it, vi } from 'vitest';

const docs: Record<string, object> = {};
const store = {
  verify: async (token: string) => ({ uid: token, email: `${token}@x.org`, secondFactor: false }),
  get: async (path: string) => ({ exists: path in docs, data: docs[path] }),
  add: vi.fn(async () => {}),
};
const auth = { revokeRefreshTokens: vi.fn(async () => {}), deleteUser: vi.fn(async () => {}) };
const backend = { pocketbase: false };
vi.mock('@/lib/server/serverStore', async (original) => ({ ...(await original<object>()), getServerStore: async () => store, usesPocketbase: () => backend.pocketbase }));
vi.mock('@/lib/server/firestoreServerStore', () => ({ adminOrConfigError: async () => ({ auth }), guarded: (fn: () => unknown) => fn() }));

import { POST } from './route';

const post = async (who: string | null, body: object) =>
  (await POST(new Request('http://x/api/account', { method: 'POST', headers: who ? { authorization: `Bearer ${who}` } : {}, body: JSON.stringify(body) }))).status;

describe('/api/account', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    backend.pocketbase = false;
    for (const key of Object.keys(docs)) delete docs[key];
    Object.assign(docs, { 'users/ada': { isAdmin: true }, 'users/dee': { role: 'dispatcher' } });
  });

  it('ends only the caller’s sessions, and records it', async () => {
    expect(await post(null, { action: 'signOutEverywhere' })).toBe(401);
    expect(await post('dee', { action: 'signOutEverywhere', userId: 'ada' })).toBe(200);
    expect(auth.revokeRefreshTokens).toHaveBeenCalledExactlyOnceWith('dee');
    expect(store.add).toHaveBeenCalledWith('audit', expect.objectContaining({ uid: 'dee', action: 'auth.signOutEverywhere' }));
  });

  it('lets only an admin delete a member’s account', async () => {
    expect(await post('dee', { action: 'deleteMember', userId: 'ada' })).toBe(403);
    expect(await post('ada', { action: 'deleteMember', userId: 'ada' })).toBe(400);
    expect(await post('ada', { action: 'deleteMember', userId: '../x' })).toBe(400);
    expect(await post('ada', { action: 'deleteMember', userId: 'login1' })).toBe(404);
    expect(auth.deleteUser).not.toHaveBeenCalled();
    expect(await post('ada', { action: 'deleteMember', userId: 'dee' })).toBe(200);
    expect(auth.deleteUser).toHaveBeenCalledExactlyOnceWith('dee');
  });

  it('asks an admin for the second step where the organization does', async () => {
    docs['settings/securitysetting'] = { value: { mfa: 'admins' } };
    expect(await post('ada', { action: 'deleteMember', userId: 'dee' })).toBe(403);
  });

  it('can be repeated after a try that stopped halfway', async () => {
    auth.deleteUser.mockRejectedValueOnce(Object.assign(new Error('gone'), { code: 'auth/user-not-found' }));
    expect(await post('ada', { action: 'deleteMember', userId: 'dee' })).toBe(200);
  });

  it('is not for PocketBase, or anything else', async () => {
    expect(await post('ada', { action: 'constructor' })).toBe(400);
    backend.pocketbase = true;
    expect(await post('ada', { action: 'signOutEverywhere' })).toBe(501);
  });
});
