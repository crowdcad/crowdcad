/**
 * Shared types for the backend service abstraction layer.
 * All adapters (Firebase, PocketBase) use these types at their boundaries.
 */

export interface ServiceUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  phoneNumber: string | null;
  /** The person confirmed this address by email. */
  emailVerified?: boolean;
}

export type Unsubscribe = () => void;

export interface DocSnapshot<T = Record<string, unknown>> {
  id: string;
  exists: boolean;
  data: T | null;
}

export type WhereOperator = '==' | '!=' | '>=' | 'array-contains';

export interface QueryConstraint {
  field: string;
  op: WhereOperator;
  value: unknown;
}

// ────────────────────────────────────────────────────────────────
// FieldValue sentinels
// Call-sites use arrayUnion/arrayRemove from '@/lib/services'
// instead of importing from 'firebase/firestore'. Each adapter
// translates these sentinels to its own backend-native equivalent.
// ────────────────────────────────────────────────────────────────

export interface ArrayUnionValue {
  readonly __type: 'array-union';
  readonly items: unknown[];
}

export interface ArrayRemoveValue {
  readonly __type: 'array-remove';
  readonly items: unknown[];
}

export type FieldValue = ArrayUnionValue | ArrayRemoveValue;

export function arrayUnion(...items: unknown[]): ArrayUnionValue {
  return { __type: 'array-union', items };
}

export function arrayRemove(...items: unknown[]): ArrayRemoveValue {
  return { __type: 'array-remove', items };
}

export function isArrayUnion(v: unknown): v is ArrayUnionValue {
  return (
    typeof v === 'object' &&
    v !== null &&
    (v as ArrayUnionValue).__type === 'array-union'
  );
}

export function isArrayRemove(v: unknown): v is ArrayRemoveValue {
  return (
    typeof v === 'object' &&
    v !== null &&
    (v as ArrayRemoveValue).__type === 'array-remove'
  );
}

// ────────────────────────────────────────────────────────────────
// Error type
// ────────────────────────────────────────────────────────────────

export class ServiceError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ServiceError';
  }
}

// ────────────────────────────────────────────────────────────────
// Two-step sign-in
// ────────────────────────────────────────────────────────────────

/**
 * How an account proves itself a second time: a code from an authenticator
 * app (TOTP), or one sent by email (only a PocketBase server without the
 * hook in pb_hooks/two-step.pb.js).
 */
export type SecondFactorMethod = 'app' | 'email';

/**
 * Thrown by signIn and reauthenticate when the account must also enter a
 * code. Finish with `authService.completeSecondFactor(code)`.
 */
export class SecondFactorRequiredError extends ServiceError {
  constructor(
    public readonly method: SecondFactorMethod,
    public readonly sentTo?: string,
    /** A recovery code works too (PocketBase). */
    recovery = false,
  ) {
    super(
      'auth/second-factor-required',
      method === 'app'
        ? recovery
          ? 'Enter the code from your authenticator app. Lost your phone? Enter a recovery code instead.'
          : 'Enter the code from your authenticator app.'
        : `Enter the code sent to ${sentTo ?? 'your email'}.`,
    );
    this.name = 'SecondFactorRequiredError';
  }
}

/**
 * Thrown by signIn and signUp when the account must have an authenticator app
 * and hasn't set one up. Carry on with `startSecondFactorSetup()`; finishing
 * the setup also finishes the sign-in.
 */
export class SecondFactorSetupRequiredError extends ServiceError {
  constructor() {
    super('auth/second-factor-setup-required', 'Your organization requires two-step sign-in. Set up an authenticator app to continue.');
    this.name = 'SecondFactorSetupRequiredError';
  }
}

export interface SecondFactorStatus {
  method: SecondFactorMethod;
  /** An authenticator app is set up (always true for email codes, which need no setup). */
  enrolled: boolean;
  /**
   * Whether this session signed in with the second step. Null when the
   * backend can't tell: PocketBase asks for it at sign-in, on its server.
   */
  usedThisSession: boolean | null;
  /** Unused recovery codes, where the backend has them (PocketBase). */
  recoveryCodesLeft?: number;
}

/** Whether this session meets a two-step requirement, as far as the backend can tell. */
export function secondFactorReady(status: SecondFactorStatus): boolean {
  return status.enrolled && status.usedThisSession !== false;
}

export interface SecondFactorSetupResult {
  /** Single-use codes to show once, for a lost phone (PocketBase). */
  recoveryCodes?: string[];
  /**
   * Set when the setup was part of a sign-in: call it to start the session,
   * once the recovery codes have been shown.
   */
  startSession?: () => void;
}

/** The mail server a PocketBase server sends through (Settings > Email). Never says the password. */
export interface EmailSettings {
  enabled: boolean;
  host: string;
  port: number;
  username: string;
  hasPassword: boolean;
  senderName: string;
  senderAddress: string;
  /** The site's address, which links in emails start with. */
  appUrl: string;
}

export type EmailSettingsInput = Pick<EmailSettings, 'host' | 'port' | 'username' | 'senderName' | 'senderAddress' | 'appUrl'> & {
  /** The mail server's password or key; '' keeps the saved one. */
  smtpPassword: string;
};

/** For admins, where the app sets up email itself (PocketBase). Changes need the admin's own password. */
export interface EmailSetup {
  /** Null on a server without pb_hooks/email.pb.js. */
  get(): Promise<EmailSettings | null>;
  /** Sends a test message to the admin, and saves only if the mail server takes it. */
  save(settings: EmailSettingsInput, adminPassword: string): Promise<EmailSettings>;
  turnOff(adminPassword: string): Promise<EmailSettings>;
}

/** What an admin can do for a member who can't sign in, on servers that send no email. Each needs the admin's own password. */
export interface MemberSignInHelp {
  available(): Promise<boolean>;
  /** Removes their authenticator app and signs them out everywhere. */
  resetSecondFactor(userId: string, adminPassword: string): Promise<void>;
  /** A single-use token for /reset-password, and how long it lasts. */
  passwordResetToken(userId: string, adminPassword: string): Promise<{ token: string; minutes: number }>;
}

export interface SecondFactorSetup {
  method: SecondFactorMethod;
  /** otpauth:// link to show as a QR code (app). */
  uri?: string;
  /** The same key, to type into the app by hand (app). */
  secret?: string;
  /** Where the test code went (email). */
  sentTo?: string;
}

// ────────────────────────────────────────────────────────────────
// Transaction context
// ────────────────────────────────────────────────────────────────

export interface TransactionContext {
  get<T>(collection: string, id: string): Promise<DocSnapshot<T>>;
  set<T>(collection: string, id: string, data: Partial<T>): void;
  update<T>(collection: string, id: string, data: Partial<T>): void;
  delete(collection: string, id: string): void;
}
