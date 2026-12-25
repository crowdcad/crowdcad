/**
 * What the member roles are and what each may do (src/lib/roles.ts), with nothing that needs a browser: the server
 * routes check the same policy (src/lib/server/access.ts).
 */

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
  // '' or missing: an account from before roles. Anything else (an integration's account) is no person's role.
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
