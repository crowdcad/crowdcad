import PocketBase, { type RecordModel } from 'pocketbase';
import { pb } from './client';
import type { IAuthService } from '../IAuthService';
import type { ServiceUser, Unsubscribe } from '../types';
import {
  SecondFactorRequiredError,
  SecondFactorSetupRequiredError,
  ServiceError,
  type EmailSettings,
  type EmailSetup,
  type MemberSignInHelp,
  type SecondFactorSetup,
  type SecondFactorSetupResult,
  type SecondFactorStatus,
} from '../types';
import { toPbAuthError as toServiceError } from './utils';
import { checkNewPassword } from '@/lib/passwordRule';

function toServiceUser(model: Record<string, unknown>): ServiceUser {
  return {
    uid: model.id as string,
    email: (model.email as string) ?? null,
    displayName: (model.name as string) ?? null,
    phoneNumber: (model.phone as string) ?? null,
    emailVerified: model.verified === true,
  };
}

/** The PocketBase "use a second auth method" reply to a password sign-in. */
function mfaIdOf(err: unknown): string | null {
  const id = (err as { response?: { mfaId?: unknown } } | null)?.response?.mfaId;
  return typeof id === 'string' && id ? id : null;
}

/**
 * A separate client for re-checking the signed-in account (unlocking, or
 * confirming before a change). PocketBase answers "now the code" with a 401,
 * and the SDK clears the session on any 401, which on the shared client would
 * sign the person out halfway through. The new session is copied over only
 * once the check succeeds.
 */
function sideClient(): PocketBase {
  const client = new PocketBase(pb.baseURL);
  client.autoCancellation(false);
  return client;
}

/** Takes over a session a side client just signed in. */
function adopt(client: PocketBase): void {
  if (client !== pb && client.authStore.token) pb.authStore.save(client.authStore.token, client.authStore.record);
}

function currentEmail(): string {
  const email = pb.authStore.isValid ? ((pb.authStore.model as Record<string, unknown> | null)?.email as string | undefined) : undefined;
  if (!email) throw new ServiceError('auth/no-current-user', 'No user is signed in.');
  return email;
}

/** A session as PocketBase answers a sign-in, plus what our own routes add. */
interface AuthAnswer {
  token: string;
  record: RecordModel;
  meta?: { ticket?: string; recoveryCodes?: string[] } | null;
}

/** What this PocketBase server can do. */
interface ServerTwoStep {
  /** Authenticator apps (pb_hooks/two-step.pb.js). */
  available: boolean;
  email: boolean;
}

const ROUTE = '/api/crowdcad/two-step';
const EMAIL_ROUTE = '/api/crowdcad/email';

const post = <T>(client: PocketBase, path: string, body: Record<string, unknown>): Promise<T> =>
  client.send<T>(`${ROUTE}${path}`, { method: 'POST', body });

/**
 * Two-step sign-in is PocketBase's own MFA: password, then a code. The users
 * collection's MFA rule (scripts/pocketbase-two-step.js) reads the security
 * setting, so the server itself refuses a token without the code; this app
 * only asks for it.
 *
 * The code comes from an authenticator app, checked by the hook in
 * pb_hooks/two-step.pb.js. A server without the hook sends it by email
 * instead, which needs SMTP set up.
 */
export class PocketbaseAuthService implements IAuthService {
  /** A sign-in or re-authentication waiting for its code (otpId: an emailed one). */
  private pending: { mfaId: string; otpId?: string; client: PocketBase } | null = null;
  /** The right password for an account that must set up an authenticator app before it gets a session. */
  private pendingSetup: string | null = null;
  /** The server's proof that the account just confirmed itself, for changing its two-step sign-in. */
  private ticket = '';
  /** A test code sent from the setup screen. */
  private pendingSetupOtp: string | null = null;

  private server: ServerTwoStep | null = null;

  private async serverTwoStep(): Promise<ServerTwoStep> {
    if (this.server) return this.server;
    try {
      this.server = await sideClient().send<ServerTwoStep>(ROUTE, { method: 'GET' });
    } catch (err) {
      if ((err as { status?: number } | null)?.status !== 404) throw toServiceError(err);
      this.server = { available: false, email: true };
    }
    return this.server;
  }

  /**
   * Asks for the second step when PocketBase wants one: throws
   * SecondFactorRequiredError for a code (sending it first, if it goes by
   * email) or SecondFactorSetupRequiredError when there's no app to ask;
   * rethrows anything else.
   */
  private async secondStepOrThrow(err: unknown, email: string, client: PocketBase = pb): Promise<never> {
    const mfaId = mfaIdOf(err);
    if (!mfaId) throw toServiceError(err);
    this.pending = null;
    this.pendingSetup = null;
    if ((await this.serverTwoStep()).available) {
      let enrolled: boolean;
      try {
        ({ enrolled } = await post<{ enrolled: boolean }>(sideClient(), '/challenge', { mfaId }));
      } catch (challengeErr) {
        throw toServiceError(challengeErr);
      }
      if (!enrolled) {
        this.pendingSetup = mfaId;
        throw new SecondFactorSetupRequiredError();
      }
      this.pending = { mfaId, client };
      throw new SecondFactorRequiredError('app', undefined, true);
    }
    try {
      const { otpId } = await client.collection('users').requestOTP(email);
      this.pending = { mfaId, otpId, client };
    } catch (otpErr) {
      throw toServiceError(otpErr);
    }
    throw new SecondFactorRequiredError('email', email);
  }

  get currentUser(): ServiceUser | null {
    if (!pb.authStore.isValid || !pb.authStore.model) return null;
    return toServiceUser(pb.authStore.model as Record<string, unknown>);
  }

  async signIn(email: string, password: string): Promise<ServiceUser> {
    try {
      const auth = await pb.collection('users').authWithPassword(email, password);
      return toServiceUser(auth.record as unknown as Record<string, unknown>);
    } catch (err) {
      return this.secondStepOrThrow(err, email);
    }
  }

  async signUp(email: string, password: string): Promise<ServiceUser> {
    checkNewPassword(password);
    try {
      // New accounts start as responders (DEFAULT_ROLE in src/lib/roles.ts, not imported here: it
      // imports the services); the users createRule allows only that.
      await pb.collection('users').create({
        email,
        password,
        passwordConfirm: password,
        role: 'responder',
      });
    } catch (err) {
      throw toServiceError(err);
    }
    // The link that confirms the address, where the server sends email. Signing up doesn't wait for it.
    void this.canEmailPasswordReset()
      .then((can) => can && sideClient().collection('users').requestVerification(email))
      .catch(() => undefined);
    // The organization may require two-step sign-in from the start.
    return this.signIn(email, password);
  }

  async signOut(): Promise<void> {
    this.pending = null;
    this.pendingSetup = null;
    this.ticket = '';
    pb.authStore.clear();
  }

  async signOutEverywhere(): Promise<void> {
    currentEmail();
    try {
      await post(pb, '/sign-out-everywhere', {});
    } catch (err) {
      throw toServiceError(err);
    }
    await this.signOut();
  }

  onAuthStateChanged(callback: (user: ServiceUser | null) => void): Unsubscribe {
    // Fire immediately with current state
    callback(this.currentUser);

    // PocketBase fires onChange when token/model changes
    const unsubscribe = pb.authStore.onChange(() => {
      callback(this.currentUser);
    });

    return unsubscribe;
  }

  async updateProfile(updates: { displayName?: string | null }): Promise<void> {
    if (!pb.authStore.isValid || !pb.authStore.model) {
      throw new ServiceError('auth/no-current-user', 'No user is signed in.');
    }
    const userId = (pb.authStore.model as Record<string, unknown>).id as string;
    const data: Record<string, unknown> = {};
    if (updates.displayName !== undefined) data.name = updates.displayName;
    try {
      await pb.collection('users').update(userId, data);
      await pb.collection('users').authRefresh();
    } catch (err) {
      throw toServiceError(err);
    }
  }

  async updatePassword(currentPassword: string, newPassword: string): Promise<void> {
    if (!pb.authStore.isValid || !pb.authStore.model) {
      throw new ServiceError('auth/no-current-user', 'No user is signed in.');
    }
    const userId = (pb.authStore.model as Record<string, unknown>).id as string;
    // Changing a password ends every session, this one too. The hook answers with a new one for this browser.
    this.ticket = '';
    checkNewPassword(newPassword);
    try {
      if ((await this.serverTwoStep()).available) {
        const { token } = await post<{ token: string }>(pb, '/password', { password: currentPassword, newPassword });
        pb.authStore.save(token, pb.authStore.record);
        return;
      }
      const email = currentEmail();
      await pb.collection('users').update(userId, {
        oldPassword: currentPassword,
        password: newPassword,
        passwordConfirm: newPassword,
      });
      const side = sideClient();
      try {
        await side.collection('users').authWithPassword(email, newPassword);
        adopt(side);
      } catch {
        // It needs an emailed code as well: signing in again asks for it.
        pb.authStore.clear();
      }
    } catch (err) {
      const failure = toServiceError(err);
      throw failure.code === 'two-step/wrong-password' ? new ServiceError('auth/wrong-password', failure.message) : failure;
    }
  }

  async reauthenticate(password: string): Promise<void> {
    const email = currentEmail();
    const side = sideClient();
    this.pendingSetup = null;
    try {
      const auth = await side.collection('users').authWithPassword(email, password);
      this.ticket = (auth.meta as AuthAnswer['meta'])?.ticket ?? '';
      adopt(side);
    } catch (err) {
      try {
        await this.secondStepOrThrow(err, email, side);
      } catch (next) {
        // The password was right and there's no app to ask for a code yet. The session carries on as it was;
        // the page asks for the setup (secondfactorgate.tsx).
        if (next instanceof SecondFactorSetupRequiredError) return;
        throw next;
      }
    }
  }

  async completeSecondFactor(code: string): Promise<void> {
    const pending = this.pending;
    if (!pending) throw new ServiceError('auth/no-pending-second-factor', 'Start again with your password.');
    try {
      if (pending.otpId) {
        await pending.client.collection('users').authWithOTP(pending.otpId, code.trim(), { mfaId: pending.mfaId });
        adopt(pending.client);
      } else {
        const auth = await post<AuthAnswer>(sideClient(), '/verify', { mfaId: pending.mfaId, code });
        this.ticket = auth.meta?.ticket ?? '';
        pb.authStore.save(auth.token, auth.record);
      }
      this.pending = null;
    } catch (err) {
      throw toServiceError(err);
    }
  }

  async secondFactorStatus(): Promise<SecondFactorStatus> {
    currentEmail();
    if (!(await this.serverTwoStep()).available) return { method: 'email', enrolled: true, usedThisSession: null };
    try {
      const { enrolled, recoveryCodesLeft } = await pb.send<{ enrolled: boolean; recoveryCodesLeft: number }>(`${ROUTE}/status`, { method: 'GET' });
      // A session can't say whether it was made with a code; without an app it certainly wasn't.
      return { method: 'app', enrolled, usedThisSession: enrolled ? null : false, recoveryCodesLeft };
    } catch (err) {
      throw toServiceError(err);
    }
  }

  async startSecondFactorSetup(): Promise<SecondFactorSetup> {
    if ((await this.serverTwoStep()).available) {
      const proof = this.pendingSetup ? { mfaId: this.pendingSetup } : { ticket: this.ticket };
      try {
        const { uri, secret } = await post<{ uri: string; secret: string }>(pb, '/setup', proof);
        return { method: 'app', uri, secret };
      } catch (err) {
        throw toServiceError(err);
      }
    }
    const email = currentEmail();
    try {
      const { otpId } = await pb.collection('users').requestOTP(email);
      this.pendingSetupOtp = otpId;
      return { method: 'email', sentTo: email };
    } catch (err) {
      throw toServiceError(err);
    }
  }

  async finishSecondFactorSetup(code: string): Promise<SecondFactorSetupResult> {
    if ((await this.serverTwoStep()).available) {
      const mfaId = this.pendingSetup;
      try {
        if (!mfaId) return await post<{ recoveryCodes: string[] }>(pb, '/setup/finish', { code });
        const auth = await post<AuthAnswer>(sideClient(), '/setup/finish', { mfaId, code });
        this.pendingSetup = null;
        return { recoveryCodes: auth.meta?.recoveryCodes, startSession: () => pb.authStore.save(auth.token, auth.record) };
      } catch (err) {
        throw toServiceError(err);
      }
    }
    const otpId = this.pendingSetupOtp;
    if (!otpId) throw new ServiceError('auth/no-pending-second-factor', 'Send a new code.');
    try {
      // Signs in again with the code alone: same account, fresh token.
      const side = sideClient();
      await side.collection('users').authWithOTP(otpId, code.trim());
      adopt(side);
      this.pendingSetupOtp = null;
      return {};
    } catch (err) {
      // The code was right but the policy already wants the password too:
      // the code still proved that mail reaches this account.
      if (mfaIdOf(err)) {
        this.pendingSetupOtp = null;
        return {};
      }
      throw toServiceError(err);
    }
  }

  async removeSecondFactor(): Promise<void> {
    // Email codes need no setup, so there's nothing to remove.
    if (!(await this.serverTwoStep()).available) return;
    try {
      await post(pb, '/remove', { ticket: this.ticket });
    } catch (err) {
      throw toServiceError(err);
    }
  }

  async newRecoveryCodes(): Promise<string[]> {
    try {
      return (await post<{ recoveryCodes: string[] }>(pb, '/recovery-codes', { ticket: this.ticket })).recoveryCodes;
    } catch (err) {
      throw toServiceError(err);
    }
  }

  readonly memberHelp: MemberSignInHelp = {
    available: async () => (await this.serverTwoStep()).available,
    resetSecondFactor: async (userId, password) => {
      try {
        await post(pb, '/admin/reset', { userId, password });
      } catch (err) {
        throw toServiceError(err);
      }
    },
    passwordResetToken: async (userId, password) => {
      try {
        return await post<{ token: string; minutes: number }>(pb, '/admin/password-link', { userId, password });
      } catch (err) {
        throw toServiceError(err);
      }
    },
  };

  async sendEmailVerification(): Promise<void> {
    try {
      await pb.collection('users').requestVerification(currentEmail());
    } catch (err) {
      throw toServiceError(err);
    }
  }

  async refreshEmailVerified(): Promise<boolean> {
    try {
      return (await pb.collection('users').authRefresh()).record.verified === true;
    } catch (err) {
      throw toServiceError(err);
    }
  }

  async confirmEmail(token: string): Promise<void> {
    try {
      await pb.collection('users').confirmVerification(token);
    } catch (err) {
      throw toServiceError(err);
    }
  }

  private async emailCall(method: 'GET' | 'POST', path = '', body?: Record<string, unknown>): Promise<EmailSettings> {
    try {
      const settings = await pb.send<EmailSettings>(`${EMAIL_ROUTE}${path}`, { method, body });
      // Whether this server sends email may just have changed.
      this.server = null;
      return settings;
    } catch (err) {
      throw toServiceError(err);
    }
  }

  readonly emailSetup: EmailSetup = {
    get: () =>
      this.emailCall('GET').catch((err) => {
        if (err instanceof ServiceError && err.code === 'auth/user-not-found') return null;
        throw err;
      }),
    save: (settings, password) => this.emailCall('POST', '', { ...settings, password }),
    turnOff: (password) => this.emailCall('POST', '/off', { password }),
  };

  async deleteCurrentUser(password: string, beforeDelete?: () => Promise<void>): Promise<void> {
    if (!pb.authStore.isValid || !pb.authStore.model) {
      throw new ServiceError('auth/no-current-user', 'No user is signed in.');
    }
    const email = (pb.authStore.model as Record<string, unknown>).email as string;
    const userId = (pb.authStore.model as Record<string, unknown>).id as string;
    try {
      // Confirm the password. Being asked for a code next means it was right.
      await sideClient()
        .collection('users')
        .authWithPassword(email, password)
        .catch((err) => {
          if (!mfaIdOf(err)) throw err;
        });
      await beforeDelete?.();
      await pb.collection('users').delete(userId);
      pb.authStore.clear();
    } catch (err) {
      throw toServiceError(err);
    }
  }

  async sendPasswordResetEmail(email: string): Promise<void> {
    // actionUrl is ignored: the link is in PocketBase's email template, which
    // scripts/setup-pocketbase.js points at /reset-password.
    try {
      await pb.collection('users').requestPasswordReset(email);
    } catch (err) {
      throw toServiceError(err);
    }
  }

  async canEmailPasswordReset(): Promise<boolean> {
    return (await this.serverTwoStep()).email;
  }

  async confirmPasswordReset(code: string, newPassword: string): Promise<void> {
    checkNewPassword(newPassword);
    try {
      await pb.collection('users').confirmPasswordReset(code, newPassword, newPassword);
    } catch (err) {
      throw toServiceError(err);
    }
  }
}
