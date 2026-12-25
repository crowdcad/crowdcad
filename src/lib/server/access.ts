/**
 * What the database rules check about an account, for the server routes: their own reads and writes use the backend's
 * credentials, which no rule applies to. Mirrors firestore.rules' isRequestingUserAdmin(), roleMay() and mfaOk().
 * Server-only.
 */
import { parseRolePermissions, ROLE_PERMISSIONS_ID, roleCan, roleOf, type Permission } from '@/lib/rolePolicy';
import { APPROVED_BEFORE } from '@/lib/emailTrust';
import type { ServerCaller, ServerStore } from './serverStore';

/** In step with SECURITY_SETTINGS_ID in src/lib/securitySettings.ts, which needs a browser. */
const SECURITY_SETTINGS = 'settings/securitysetting';

async function secondStepFor(store: ServerStore): Promise<unknown> {
  return (await store.get<{ value?: { mfa?: unknown } }>(SECURITY_SETTINGS)).data?.value?.mfa;
}

/** Whether the session signed in with every step the organization asks of everyone. */
export async function hasRequiredSteps(store: ServerStore, caller: ServerCaller): Promise<boolean> {
  return caller.secondFactor !== false || (await secondStepFor(store)) !== 'everyone';
}

/** An admin, signed in with the second step wherever admins need one. */
export async function callerIsAdmin(store: ServerStore, caller: ServerCaller): Promise<boolean> {
  if ((await store.get<{ isAdmin?: unknown }>(`users/${caller.uid}`)).data?.isAdmin !== true) return false;
  if (caller.secondFactor !== false) return true;
  const policy = await secondStepFor(store);
  return policy !== 'admins' && policy !== 'everyone';
}

/** Whether the caller's member role allows `permission` (Settings > Roles). */
export async function callerMay(store: ServerStore, caller: ServerCaller, permission: Permission): Promise<boolean> {
  if (!(await hasRequiredSteps(store, caller))) return false;
  if (await callerIsAdmin(store, caller)) return true;
  const [user, permissions] = await Promise.all([store.get<{ role?: unknown }>(`users/${caller.uid}`), store.get(`settings/${ROLE_PERMISSIONS_ID}`)]);
  // An admin who skipped the second step is a dispatcher until they do it.
  const role = roleOf({ role: user.data?.role }, user.exists);
  return roleCan(role, parseRolePermissions(permissions.data ?? null), permission);
}

/**
 * Whether the caller's address is known to be theirs, so what's shared with it opens: they confirmed it by email, or an
 * admin approved it. Mirrors firestore.rules' emailTrusted(); src/lib/emailTrust.ts has the words for each state.
 */
export async function hasTrustedEmail(store: ServerStore, caller: ServerCaller): Promise<boolean> {
  if (!caller.email) return false;
  if (caller.emailVerified === true) return true;
  const user = (await store.get<{ email?: unknown; approvedEmail?: unknown }>(`users/${caller.uid}`)).data;
  const approved = user?.approvedEmail ?? user?.email;
  return approved === APPROVED_BEFORE || (typeof approved === 'string' && approved.toLowerCase() === caller.email.toLowerCase());
}
