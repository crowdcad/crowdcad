/** Calls /api/account (src/app/api/account/route.ts): what only the server may do to a Firebase sign-in account. */
import { ServiceError } from '@/lib/services/types';

export type AccountRequest = { action: 'signOutEverywhere' } | { action: 'deleteMember'; userId: string };

/** The server has no Firebase credentials, so this has to be done in the Firebase console. */
export const ACCOUNT_SERVER_UNAVAILABLE = 'account/server-unavailable';

export async function callAccount(request: AccountRequest, token: string | null): Promise<void> {
  const unavailable = () => new ServiceError(ACCOUNT_SERVER_UNAVAILABLE, "This needs the server's Firebase credentials, which this deployment doesn't have.");
  if (!token) throw new ServiceError('auth/no-current-user', 'Sign in again.');
  let res: Response;
  try {
    res = await fetch('/api/account', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(request),
    });
  } catch {
    throw new ServiceError('unavailable', "The server didn't answer. Check your connection and try again.");
  }
  if (res.ok) return;
  if (res.status === 404 || res.status === 501) throw unavailable();
  const { error } = (await res.json().catch(() => ({}))) as { error?: string };
  throw new ServiceError('account/refused', error || `The server refused (${res.status}).`);
}
