/**
 * Member roles and what each may do (Settings > Roles).
 *
 * - Admin: everything, always. Stored as the user record's `isAdmin`, as before.
 * - Supervisor, Dispatcher, Responder: the user record's `role`. What they may do is the
 *   organization's choice, kept in one settings record (`rolepermissions`); Supervisor and
 *   Dispatcher start the same, with everything on. Responder starts with everything off: it
 *   marks field staff in the roster, ready for a responder sign-in later.
 *
 * New accounts are responders. An account from before roles (a user record with no `role`)
 * counts as a dispatcher, so nobody lost access when roles arrived; one with no user record at
 * all counts as a responder. The database rules (firestore.rules, scripts/setup-pocketbase.js)
 * read the same record and the same defaults, so these match them.
 */
import { auditLog, dbService, type Unsubscribe } from '@/lib/services';
import { answerWait, isConnectionError } from '@/lib/offline/connection';
import { readLastKnown, writeLastKnown } from '@/lib/offline/lastKnown';
import { parseRolePermissions, ROLE_LABELS, ROLE_PERMISSIONS_ID, ROLE_PERMISSIONS_KEY, ROLES, type Role, type RolePermissions } from './rolePolicy';

export * from './rolePolicy';

const SETTINGS_COLLECTION = 'settings';
const LAST_PERMISSIONS_KEY = 'ccad-role-permissions';

/** Live permissions; the defaults while the record is missing or unreadable. */
export function subscribeRolePermissions(onChange: (permissions: RolePermissions) => void): Unsubscribe {
  let live = false;
  const answer = (snap: { exists: boolean; data: unknown }) => {
    const raw = snap.exists ? snap.data : null;
    writeLastKnown(LAST_PERMISSIONS_KEY, raw);
    clearTimeout(waiting);
    onChange(parseRolePermissions(raw));
  };
  // While the server can't be reached: what this browser last read.
  const lastKnown = () => onChange(parseRolePermissions(readLastKnown(LAST_PERMISSIONS_KEY)));
  const fail = (error: unknown) => (isConnectionError(error) ? lastKnown() : onChange(parseRolePermissions(null)));
  const waiting = setTimeout(lastKnown, answerWait());
  // A one-off read first: on PocketBase a subscription takes 30 s to say a record is missing, and pages wait on this.
  dbService.getDocument(SETTINGS_COLLECTION, ROLE_PERMISSIONS_ID).then(
    (snap) => {
      if (!live) answer(snap);
    },
    (error) => {
      if (!live) fail(error);
    },
  );
  const unsubscribe = dbService.subscribeToDocument(
    SETTINGS_COLLECTION,
    ROLE_PERMISSIONS_ID,
    (snap) => {
      live = true;
      answer(snap);
    },
    fail,
  );
  return () => {
    live = true;
    clearTimeout(waiting);
    unsubscribe();
  };
}

/** Saves the permissions (admins only), every key written out so the database rules never fall back. */
export async function saveRolePermissions(next: RolePermissions): Promise<void> {
  const clean = parseRolePermissions({ value: next });
  await dbService.setDocument(SETTINGS_COLLECTION, ROLE_PERMISSIONS_ID, { key: ROLE_PERMISSIONS_KEY, value: clean }, { merge: true });
  void auditLog.record({ action: 'settings.change', target: 'roles.permissions' });
}

/**
 * Sets a member's role (admins only). Admin flips `isAdmin` on; any other role turns it off and
 * stores `role`. `userId` is the account's id; the roster entry with the same email (if any)
 * shows the role too.
 */
export async function setMemberRole(userId: string | null, email: string | null, role: Role): Promise<void> {
  if (userId) {
    const data: Record<string, unknown> = role === 'admin' ? { isAdmin: true } : { isAdmin: false, role };
    await dbService.setDocument('users', userId, data, { merge: true });
  }
  if (email) {
    const entries = await dbService
      .queryCollection<{ email?: string }>('roster', [{ field: 'email', op: '==', value: email.trim().toLowerCase() }])
      .catch(() => []);
    await Promise.all(entries.filter((e) => e.exists).map((e) => dbService.updateDocument('roster', e.id, { role })));
  }
  void auditLog.record({ action: 'role.change', target: email ?? userId ?? '', detail: ROLE_LABELS[role] });
}

/**
 * A role picked in the roster for someone by email: set on their account too when one has that email
 * (admins only). Quiet when there's no such account; the roster entry shows the role either way.
 */
export async function applyRoleToAccount(email: string, role: Role): Promise<void> {
  const found = await dbService
    .queryCollection('users', [{ field: 'email', op: '==', value: email.trim().toLowerCase() }])
    .catch(() => []);
  const account = found.find((d) => d.exists);
  if (account) await setMemberRole(account.id, email, role);
}

export const isRole = (v: unknown): v is Role => typeof v === 'string' && (ROLES as readonly string[]).includes(v);
