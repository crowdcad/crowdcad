import type { EmailSetup, MemberSignInHelp, SecondFactorSetup, SecondFactorSetupResult, SecondFactorStatus, ServiceUser, Unsubscribe } from './types';

export interface IAuthService {
  /**
   * Throws SecondFactorRequiredError when the account must also enter a code
   * (two-step sign-in, Profile > Admin > Security); finish with
   * completeSecondFactor. Throws SecondFactorSetupRequiredError when it must
   * set up an authenticator app first.
   */
  signIn(email: string, password: string): Promise<ServiceUser>;
  signUp(email: string, password: string): Promise<ServiceUser>;
  signOut(): Promise<void>;

  /** Ends the signed-in account's sessions on every device, then signs out here. */
  signOutEverywhere(): Promise<void>;

  /** Subscribe to auth state changes. Fires immediately with the current user. */
  onAuthStateChanged(callback: (user: ServiceUser | null) => void): Unsubscribe;

  /** Update display name for the current user. */
  updateProfile(updates: { displayName?: string | null }): Promise<void>;

  /** Re-authenticates with currentPassword before setting the new one. */
  updatePassword(currentPassword: string, newPassword: string): Promise<void>;

  /**
   * Confirms the signed-in account's password (e.g. to unlock an idle-locked
   * page). Throws when it's wrong, and SecondFactorRequiredError when a code
   * is needed too.
   */
  reauthenticate(password: string): Promise<void>;

  /** Finishes a signIn or reauthenticate that stopped at SecondFactorRequiredError. */
  completeSecondFactor(code: string): Promise<void>;

  /** The signed-in account's two-step sign-in. */
  secondFactorStatus(): Promise<SecondFactorStatus>;

  /**
   * Starts setting up the second step for the signed-in account. App: returns
   * the QR link and key (call reauthenticate first; Firebase wants a recent
   * sign-in). Email: sends a test code, proving mail works.
   */
  startSecondFactorSetup(): Promise<SecondFactorSetup>;

  /** Confirms the setup with the first code. */
  finishSecondFactorSetup(code: string): Promise<SecondFactorSetupResult>;

  /** Replaces the recovery codes (call reauthenticate first). Only where the backend has them. */
  newRecoveryCodes?(): Promise<string[]>;

  /** For admins, on a backend where the app itself can help a member back in (PocketBase). */
  readonly memberHelp?: MemberSignInHelp;

  /** Removes the authenticator app (call reauthenticate first). Nothing to remove for email codes. */
  removeSecondFactor(): Promise<void>;

  /**
   * Sends the signed-in account a link to confirm its email. What others share with an address opens only once it's
   * confirmed or an admin approved it (src/lib/emailTrust.ts), and Firebase needs it before an app can be set up.
   */
  sendEmailVerification(): Promise<void>;

  /** Asks the server whether the address is confirmed now, and brings this session up to date. */
  refreshEmailVerified(): Promise<boolean>;

  /** Confirms an address with the token of an emailed link (/verify-email). Firebase has its own page for it. */
  confirmEmail(token: string): Promise<void>;

  /** Setting up the mail server from the app, where the backend needs one. */
  readonly emailSetup?: EmailSetup;

  /**
   * Checks the password, then permanently deletes the account and its `users` record. `beforeDelete` runs in
   * between, still signed in: anything else that goes with the account belongs there, never before this call.
   */
  deleteCurrentUser(password: string, beforeDelete?: () => Promise<void>): Promise<void>;

  /**
   * Sends a password-reset email for an account that's locked out (doesn't
   * know its current password). `actionUrl` (Firebase only) is where the
   * reset link in the email points back into this app; PocketBase's link
   * destination is controlled by its own email template instead.
   */
  sendPasswordResetEmail(email: string, actionUrl?: string): Promise<void>;

  /** False when this server can't send email, so reset links and approvals have to come from an admin. */
  canEmailPasswordReset(): Promise<boolean>;

  /** Completes a password reset using the code/token pulled from the reset-link URL. */
  confirmPasswordReset(code: string, newPassword: string): Promise<void>;

  /** Synchronous access to the current user (null if not signed in or not yet resolved). */
  readonly currentUser: ServiceUser | null;
}
