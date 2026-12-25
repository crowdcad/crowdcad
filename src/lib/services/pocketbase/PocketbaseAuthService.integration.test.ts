/**
 * Signing in with an authenticator app through the app's own auth service, against a real PocketBase with
 * pb_hooks/two-step.pb.js. The routes themselves are covered by tests/rules/pocketbase/two-step.mjs. Skipped unless
 * PB_TEST_URL, PB_ADMIN_EMAIL and PB_ADMIN_PASSWORD are set; run it with npm run test:pocketbase.
 */
import PocketBase from 'pocketbase';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IAuthService } from '../IAuthService';
import totp from '../../../../pb_hooks/two-step/totp.js';

const url = process.env.PB_TEST_URL;
const run = url && process.env.PB_ADMIN_EMAIL && process.env.PB_ADMIN_PASSWORD ? describe : describe.skip;
const PASSWORD = 'Passw0rd!auth';

run('PocketBase two-step sign-in', () => {
  let auth: IAuthService;
  let su: PocketBase;
  let n = 0;

  const code = (secret: string) => totp.codeAt(secret, Math.floor(Date.now() / 30_000)) as string;
  const account = async (extra = {}) => {
    const email = `auth${++n}-${Date.now()}@x.org`;
    const { id } = await su.collection('users').create({ email, password: PASSWORD, passwordConfirm: PASSWORD, ...extra });
    return { id, email };
  };
  /** Only ever 'admins': the other suites share this server and sign in as dispatchers. */
  const setPolicy = (mfa: 'off' | 'admins') => su.collection('settings').update('securitysetting', { value: { idleLockMinutes: 0, mfa } });
  /** Lets the current code be used again instead of waiting for the next one. */
  const fresh = (id: string) => su.collection('twoStep').update(id, { lastStep: 0 });
  const failsWith = (promise: Promise<unknown>, errorCode: string) => expect(promise).rejects.toMatchObject({ code: errorCode });

  beforeAll(async () => {
    process.env.NEXT_PUBLIC_BACKEND = 'pocketbase';
    process.env.NEXT_PUBLIC_POCKETBASE_URL = url;
    vi.resetModules();
    const { PocketbaseAuthService } = await import('./PocketbaseAuthService');
    auth = new PocketbaseAuthService();
    su = new PocketBase(url);
    su.autoCancellation(false);
    await su.collection('_superusers').authWithPassword(process.env.PB_ADMIN_EMAIL!, process.env.PB_ADMIN_PASSWORD!);
  });
  beforeEach(async () => {
    await auth.signOut();
    await setPolicy('off');
  });
  afterAll(() => setPolicy('off'));

  /** Signs in and sets up an app, as Profile > Security does. */
  const withApp = async () => {
    const user = await account();
    await auth.signIn(user.email, PASSWORD);
    await auth.reauthenticate(PASSWORD);
    const { secret } = await auth.startSecondFactorSetup();
    const result = await auth.finishSecondFactorSetup(code(secret!));
    expect(result.startSession).toBeUndefined();
    await fresh(user.id);
    return { ...user, secret: secret!, recoveryCodes: result.recoveryCodes! };
  };

  it('sets one up, then asks for it at sign-in', async () => {
    const user = await withApp();
    expect(await auth.secondFactorStatus()).toEqual({ method: 'app', enrolled: true, usedThisSession: null, recoveryCodesLeft: 10 });
    await auth.signOut();
    await failsWith(auth.signIn(user.email, PASSWORD), 'auth/second-factor-required');
    expect(auth.currentUser).toBeNull();
    await failsWith(auth.completeSecondFactor('000000'), 'two-step/wrong-code');
    await auth.completeSecondFactor(code(user.secret));
    expect(auth.currentUser?.uid).toBe(user.id);
  });

  it('signs in with a recovery code as it is written', async () => {
    const user = await withApp();
    await auth.signOut();
    await failsWith(auth.signIn(user.email, PASSWORD), 'auth/second-factor-required');
    await auth.completeSecondFactor(` ${user.recoveryCodes[0]} `);
    expect((await auth.secondFactorStatus()).recoveryCodesLeft).toBe(9);
  });

  it('replaces the recovery codes and removes the app once confirmed, keeping the session', async () => {
    const user = await withApp();
    await failsWith(auth.removeSecondFactor(), 'two-step/confirm-again');
    await failsWith(auth.reauthenticate(PASSWORD), 'auth/second-factor-required');
    expect(auth.currentUser?.uid).toBe(user.id);
    await auth.completeSecondFactor(code(user.secret));
    expect(await auth.newRecoveryCodes!()).toHaveLength(10);
    await auth.removeSecondFactor();
    expect(await auth.secondFactorStatus()).toMatchObject({ enrolled: false, usedThisSession: false });
    await auth.signOut();
    await auth.signIn(user.email, PASSWORD);
    expect(auth.currentUser?.uid).toBe(user.id);
  });

  it('sets one up during a sign-in that requires it, and starts the session only when told', async () => {
    await setPolicy('admins');
    const user = await account({ isAdmin: true });
    await failsWith(auth.signIn(user.email, PASSWORD), 'auth/second-factor-setup-required');
    const { secret } = await auth.startSecondFactorSetup();
    const result = await auth.finishSecondFactorSetup(code(secret!));
    expect(result.recoveryCodes).toHaveLength(10);
    expect(auth.currentUser).toBeNull();
    result.startSession!();
    expect(auth.currentUser?.uid).toBe(user.id);
  });

  it('signs a new account in the same way, so it is asked too', async () => {
    const signIn = vi.spyOn(auth, 'signIn');
    const email = `new-${Date.now()}@x.org`;
    expect((await auth.signUp(email, PASSWORD)).email).toBe(email);
    expect(signIn).toHaveBeenCalledWith(email, PASSWORD);
    signIn.mockRestore();
  });

  it('lets a session from before it was required confirm its password, then set one up', async () => {
    const user = await account({ isAdmin: true });
    await auth.signIn(user.email, PASSWORD);
    await setPolicy('admins');
    await failsWith(auth.reauthenticate('wrong'), 'auth/invalid-credential');
    await auth.reauthenticate(PASSWORD);
    expect(auth.currentUser?.uid).toBe(user.id);
    const { secret } = await auth.startSecondFactorSetup();
    (await auth.finishSecondFactorSetup(code(secret!))).startSession!();
    expect((await auth.secondFactorStatus()).enrolled).toBe(true);
  });

  it('lets an admin make a reset link and remove a lost phone', async () => {
    const member = await withApp();
    await auth.signOut();
    const admin = await account({ isAdmin: true });
    await auth.signIn(admin.email, PASSWORD);
    expect(await auth.memberHelp!.available()).toBe(true);
    await failsWith(auth.memberHelp!.passwordResetToken(member.id, 'wrong'), 'two-step/wrong-password');
    expect(auth.currentUser?.uid).toBe(admin.id);
    const { token } = await auth.memberHelp!.passwordResetToken(member.id, PASSWORD);
    await auth.confirmPasswordReset(token, 'Changed1Passw0rd!');
    await auth.memberHelp!.resetSecondFactor(member.id, PASSWORD);
    await auth.signOut();
    await auth.signIn(member.email, 'Changed1Passw0rd!');
    expect(auth.currentUser?.uid).toBe(member.id);
  });

  it('deletes an account that uses an app', async () => {
    const user = await withApp();
    const first = vi.fn(async () => {});
    await failsWith(auth.deleteCurrentUser('wrong', first), 'auth/invalid-credential');
    expect(first).not.toHaveBeenCalled();
    expect(auth.currentUser?.uid).toBe(user.id);
    await su.collection('users').getOne(user.id);
    await auth.deleteCurrentUser(PASSWORD, first);
    expect(first).toHaveBeenCalledOnce();
    await expect(su.collection('users').getOne(user.id)).rejects.toMatchObject({ status: 404 });
  });

  it('changes a password and stays signed in, app or not', async () => {
    const users: { id: string; email: string; secret?: string }[] = [await withApp(), await account()];
    for (const user of users) {
      await auth.signOut();
      await auth.signIn(user.email, PASSWORD).catch(async () => auth.completeSecondFactor(code(user.secret!)));
      await failsWith(auth.updatePassword('wrong', 'Changed1Passw0rd!'), 'auth/wrong-password');
      await failsWith(auth.updatePassword(PASSWORD, 'short'), 'auth/weak-password');
      await auth.updatePassword(PASSWORD, 'Changed1Passw0rd!');
      // Only a session the server still accepts can do this.
      await auth.updateProfile({ displayName: 'Still here' });
      expect((await su.collection('users').getOne(user.id)).name).toBe('Still here');
      await failsWith(auth.deleteCurrentUser(PASSWORD), 'auth/invalid-credential');
    }
  });

  it('signs out everywhere', async () => {
    const user = await account();
    await auth.signIn(user.email, PASSWORD);
    const other = new PocketBase(process.env.PB_TEST_URL);
    await other.collection('users').authWithPassword(user.email, PASSWORD);
    await auth.signOutEverywhere();
    expect(auth.currentUser).toBeNull();
    await expect(other.collection('users').authRefresh()).rejects.toMatchObject({ status: 401 });
  });

  it('knows this server sends no email', async () => {
    expect(await auth.canEmailPasswordReset()).toBe(false);
  });

  it('falls back to emailed codes on a server without the hook', async () => {
    const { PocketbaseAuthService } = await import('./PocketbaseAuthService');
    const old = new PocketbaseAuthService();
    const user = await account();
    await old.signIn(user.email, PASSWORD);
    const real = globalThis.fetch;
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) =>
      String(input).includes('/api/crowdcad/') ? new Response('{"message":"not found"}', { status: 404 }) : real(input, init),
    );
    try {
      expect(await old.secondFactorStatus()).toEqual({ method: 'email', enrolled: true, usedThisSession: null });
      expect(await old.canEmailPasswordReset()).toBe(true);
      expect(await old.memberHelp.available()).toBe(false);
      await old.updatePassword(PASSWORD, 'Changed1Passw0rd!');
      await old.updateProfile({ displayName: 'Still here' });
    } finally {
      spy.mockRestore();
    }
  });
});
