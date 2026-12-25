/**
 * Whether an account's email address is known to be its person's own. Anyone can sign up with any address, so what's
 * shared by address opens only once the address is confirmed: by the link sent to it, or by an admin (Settings >
 * People), who puts the address in the user record's `approvedEmail`. Accounts from before this was checked keep what
 * they had until an admin takes it back. The database rules decide (emailTrusted() in firestore.rules, EMAIL_TRUSTED in
 * scripts/pocketbase-rules.js); this matches them.
 */
import type { UserDoc } from './userDoc';

/** What setup-pocketbase.js puts in `approvedEmail` for an existing account. On Firebase those have no such field. */
export const APPROVED_BEFORE = 'before';

export type EmailTrust = 'confirmed' | 'approved' | 'before' | 'waiting';

export function emailTrust(user: Pick<UserDoc, 'email' | 'approvedEmail' | 'emailVerified' | 'verified'> | null | undefined, email = user?.email): EmailTrust {
  if (user?.emailVerified === true || user?.verified === true) return 'confirmed';
  if (!user) return 'waiting';
  const approved = user.approvedEmail;
  if (approved === undefined || approved === null || approved === APPROVED_BEFORE) return 'before';
  return approved !== '' && approved.toLowerCase() === (email ?? '').toLowerCase() ? 'approved' : 'waiting';
}
