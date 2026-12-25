import { describe, expect, it } from 'vitest';
import { SECURITY_SETTINGS_ID } from '@/lib/securitySettings';
import { mayDeleteEvent } from '@/lib/records/server';
import { callerIsAdmin, callerMay, hasRequiredSteps } from './access';
import type { ServerStore } from './serverStore';

const event = (fields: { userId: string; orgId?: string }) => ({ name: 'E', ...fields }) as Parameters<typeof mayDeleteEvent>[1];

const storeWith = (docs: Record<string, object>, members: string[] = []) =>
  ({
    get: async (path: string) => ({ exists: path in docs, data: docs[path] }),
    orgMembers: async () => members,
  }) as unknown as ServerStore;
const policy = (mfa: string) => ({ [`settings/${SECURITY_SETTINGS_ID}`]: { value: { mfa } } });
const admin = { 'users/a': { isAdmin: true } };

describe('callerIsAdmin', () => {
  it('needs the second step only where the organization asks admins for it', async () => {
    const skipped = { uid: 'a', secondFactor: false };
    expect(await callerIsAdmin(storeWith(admin), skipped)).toBe(true);
    expect(await callerIsAdmin(storeWith({ ...admin, ...policy('off') }), skipped)).toBe(true);
    for (const mfa of ['admins', 'everyone']) {
      expect(await callerIsAdmin(storeWith({ ...admin, ...policy(mfa) }), skipped)).toBe(false);
      expect(await callerIsAdmin(storeWith({ ...admin, ...policy(mfa) }), { uid: 'a', secondFactor: true })).toBe(true);
      // PocketBase asks before it signs anyone in, so its sessions don't say.
      expect(await callerIsAdmin(storeWith({ ...admin, ...policy(mfa) }), { uid: 'a' })).toBe(true);
    }
  });

  it('refuses everyone else', async () => {
    expect(await callerIsAdmin(storeWith({ 'users/b': { isAdmin: 'true' } }), { uid: 'b' })).toBe(false);
    expect(await callerIsAdmin(storeWith({}), { uid: 'b' })).toBe(false);
  });
});

describe('callerMay', () => {
  const may = (docs: Record<string, object>, caller = { uid: 'u' } as { uid: string; secondFactor?: boolean }) => callerMay(storeWith(docs), caller, 'viewEvents');

  it('follows the member role', async () => {
    expect(await may({ 'users/u': { role: 'dispatcher' } })).toBe(true);
    expect(await may({ 'users/u': { role: '' } })).toBe(true);
    expect(await may({ 'users/u': { role: 'responder' } })).toBe(false);
    expect(await may({ 'users/u': { role: 'bridge' } })).toBe(false);
    expect(await may({})).toBe(false);
  });

  it('follows what the organization lets each role do', async () => {
    const settings = { 'settings/rolepermissions': { value: { dispatcher: { viewEvents: false }, responder: { viewEvents: true } } } };
    expect(await may({ 'users/u': { role: 'dispatcher' }, ...settings })).toBe(false);
    expect(await may({ 'users/u': { role: 'responder' }, ...settings })).toBe(true);
  });

  it('refuses a session that skipped the second step everyone needs', async () => {
    const docs = { 'users/u': { role: 'dispatcher' }, ...policy('everyone') };
    expect(await may(docs, { uid: 'u', secondFactor: false })).toBe(false);
    expect(await may(docs, { uid: 'u', secondFactor: true })).toBe(true);
    expect(await hasRequiredSteps(storeWith(policy('admins')), { uid: 'u', secondFactor: false })).toBe(true);
  });
});

describe('mayDeleteEvent', () => {
  it("is the owner's, their organization's and admins'", async () => {
    const docs = { 'users/u': { role: 'dispatcher' }, 'users/r': { role: 'responder' }, ...admin };
    expect(await mayDeleteEvent(storeWith(docs), event({ userId: 'u' }), { uid: 'u' })).toBe(true);
    expect(await mayDeleteEvent(storeWith(docs), event({ userId: 'x' }), { uid: 'u' })).toBe(false);
    expect(await mayDeleteEvent(storeWith(docs, ['u']), event({ userId: 'x', orgId: 'o' }), { uid: 'u' })).toBe(true);
    expect(await mayDeleteEvent(storeWith(docs), event({ userId: 'r' }), { uid: 'r' })).toBe(false);
    expect(await mayDeleteEvent(storeWith(docs), event({ userId: 'x' }), { uid: 'a' })).toBe(true);
  });
});
