/** Shape of a document in the `users` collection (keyed by uid), as read/written ad hoc across the app. */
export interface UserDoc {
  email?: string | null;
  displayName?: string | null;
  phoneNumber?: string | null;
  lastPasswordChange?: unknown;
  isAdmin?: boolean;
  /** 'supervisor' | 'dispatcher' | 'responder' (src/lib/roles.ts); missing on accounts from before roles. */
  role?: string;
  /** The address an admin approved as this person's own; '' while nobody has (src/lib/emailTrust.ts). */
  approvedEmail?: string;
  /** They confirmed their address by email: `emailVerified` on Firebase, `verified` on PocketBase. */
  emailVerified?: boolean;
  verified?: boolean;
  /** Built-in preset id ('crowdcad-default' | 'crowdcad-french') or a dispatchVocabularyPresets doc id. */
  dispatchVocabularyPresetId?: string;
}
