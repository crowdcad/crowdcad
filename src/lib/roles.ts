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

const LAST_PERMISSIONS_KEY = 'ccad-role-permissions';

export type Role = 'admin' | 'supervisor' | 'dispatcher' | 'responder';
/** The roles an admin can tune in Settings > Roles (admins can always do everything). */
export type StaffRole = Exclude<Role, 'admin'>;

export const ROLES: readonly Role[] = ['admin', 'supervisor', 'dispatcher', 'responder'];
export const STAFF_ROLES: readonly StaffRole[] = ['supervisor', 'dispatcher', 'responder'];
/** What a new account is. */
export const DEFAULT_ROLE: StaffRole = 'responder';
/** What an account from before roles counts as. */
export const LEGACY_ROLE: StaffRole = 'dispatcher';

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Admin',
  supervisor: 'Supervisor',
  dispatcher: 'Dispatcher',
  responder: 'Responder',
};

export const PERMISSIONS = [
  { key: 'viewEvents', label: 'View events', hint: 'Open the events they set up, are shared with, or that are org-wide, and dispatch them' },
  { key: 'createEvents', label: 'Start new events', hint: 'Set up new events' },
  { key: 'viewPastEvents', label: 'View past events', hint: 'Recent events and summaries after an event ends' },
  { key: 'exportEventLogs', label: 'Export event logs', hint: 'Download logs, reports and records' },
  { key: 'viewRoster', label: 'See the whole roster', hint: 'Everyone can always see their own entry' },
] as const;
export type Permission = (typeof PERMISSIONS)[number]['key'];
export type RolePermissions = Record<StaffRole, Record<Permission, boolean>>;

export const ROLE_PERMISSIONS_ID = 'rolepermissions';
export const ROLE_PERMISSIONS_KEY = 'rolePermissions';
const SETTINGS_COLLECTION = 'settings';

/** A permission nobody has set yet: on for supervisors and dispatchers, off for responders (the rules' default too). */
const defaultFor = (role: StaffRole): boolean => role !== 'responder';

export const DEFAULT_ROLE_PERMISSIONS: RolePermissions = Object.fromEntries(
  STAFF_ROLES.map((role) => [role, Object.fromEntries(PERMISSIONS.map((p) => [p.key, defaultFor(role)]))]),
) as RolePermissions;

const isStaffRole = (v: unknown): v is StaffRole => typeof v === 'string' && (STAFF_ROLES as readonly string[]).includes(v);

/**
 * The account's role from its user record (`exists` false when it has none).
 * `isAdmin` wins; a known `role` is used; a record without one is from before roles.
 */
export function roleOf(record: { isAdmin?: unknown; role?: unknown } | null | undefined, exists: boolean): Role {
  if (!exists || !record) return DEFAULT_ROLE;
  if (record.isAdmin === true) return 'admin';
  if (isStaffRole(record.role)) return record.role;
  // '' or missing: an account from before roles. Anything else (a TAK bridge's 'bridge') is no person's role.
  return record.role === undefined || record.role === null || record.role === '' ? LEGACY_ROLE : 'responder';
}

/** Reads the stored record (`{ value: {...} }`), filling anything missing with the defaults. */
export function parseRolePermissions(raw: unknown): RolePermissions {
  const value = (raw as { value?: unknown } | null)?.value;
  const v = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  return Object.fromEntries(
    STAFF_ROLES.map((role) => {
      const r = v[role] && typeof v[role] === 'object' ? (v[role] as Record<string, unknown>) : {};
      return [role, Object.fromEntries(PERMISSIONS.map((p) => [p.key, typeof r[p.key] === 'boolean' ? (r[p.key] as boolean) : defaultFor(role)]))];
    }),
  ) as RolePermissions;
}

/** Whether `role` may do `permission` under `permissions`. Admins always may. */
export function roleCan(role: Role, permissions: RolePermissions, permission: Permission): boolean {
  if (role === 'admin') return true;
  return permissions[role][permission];
}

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
