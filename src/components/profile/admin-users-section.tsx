'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button, Card, CardBody, Input, Select, SelectItem } from '@heroui/react';
import { SettingsBlock, TextAction } from '@/components/settings/blocks';
import { Trash2 } from '@/components/ui/icons';
import { auditLog, dbService, isPocketbaseBackend } from '@/lib/services';
import type { Event } from '@/app/types';
import { deleteEvent } from '@/lib/records/client';
import type { UserDoc } from '@/lib/userDoc';
import type { ServiceUser } from '@/lib/services';
import { FIELD_CLASSNAMES } from '@/components/ui/fieldClassNames';
import CrowdcadLoader from '@/components/ui/crowdcad-loader';
import { ROLE_LABELS, ROLES, roleOf, setMemberRole, type Role } from '@/lib/roles';

interface UserRow {
  id: string;
  email: string;
  displayName: string;
  isAdmin: boolean;
  role: Role;
}

function toRow(id: string, data: UserDoc & Record<string, unknown>): UserRow {
  return {
    id,
    email: (data.email as string) || '(no email on record)',
    displayName: (data.displayName as string) || (data.name as string) || '',
    isAdmin: Boolean(data.isAdmin),
    role: roleOf(data, true),
  };
}

/** A person's account: not an integration's (any other `role`, e.g. a server's sign-in). */
const isPerson = (data: Record<string, unknown>) =>
  data.isAdmin === true || data.role === undefined || data.role === null || ['', ...ROLES].includes(data.role as string);

/** Deletes everything a user owns (venues, events, dispatch logs) plus their `users/{id}` doc.
 *  Events go through deleteEvent, so everything kept for them goes too; one on legal hold stops the
 *  whole deletion before anything is removed, so the account stays for the held record.
 *  On PocketBase, deleting the `users` record also deletes the underlying auth account.
 *  On Firebase, the Auth account itself is untouched — it has no privileged server-side path
 *  here — so it must be removed separately via the Firebase Console if a full account removal
 *  is needed. */
async function deleteUserAndData(userId: string): Promise<void> {
  const [venues, events, logs] = await Promise.all([
    dbService.queryCollection('venues', [{ field: 'userId', op: '==', value: userId }]),
    dbService.queryCollection<Event>('events', [{ field: 'userId', op: '==', value: userId }]),
    dbService.queryCollection('dispatchLogs', [{ field: 'userId', op: '==', value: userId }]),
  ]);
  const held = events.filter((e) => e.data?.legalHold === true);
  if (held.length) {
    throw new Error(`${held.length} of this user's events ${held.length === 1 ? 'is' : 'are'} on legal hold. Release the hold first.`);
  }

  for (const e of events) await deleteEvent(e.id, e.data?.name);
  await Promise.all([
    ...venues.map((v) => dbService.deleteDocument('venues', v.id)),
    ...logs.map((l) => dbService.deleteDocument('dispatchLogs', l.id)),
  ]);

  await dbService.deleteDocument('users', userId);
  void auditLog.record({ action: 'admin.deleteUser', target: userId, detail: `${venues.length} venues, ${events.length} events` });
}

export default function AdminUsersSection({ currentUser }: { currentUser: ServiceUser }) {
  const [rows, setRows] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  /** An Admin grant or removal waiting for confirmation: who, and the role they'd have. */
  const [adminTarget, setAdminTarget] = useState<{ row: UserRow; role: Role } | null>(null);
  const [roleError, setRoleError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const docs = await dbService.getCollection<UserDoc & Record<string, unknown>>('users');
      setRows(docs.filter((d) => isPerson(d.data ?? {})).map((d) => toRow(d.id, d.data ?? {})));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) => r.email.toLowerCase().includes(q) || r.displayName.toLowerCase().includes(q),
    );
  }, [rows, search]);

  const changeRole = async (row: UserRow, role: Role) => {
    setAdminTarget(null);
    setRoleError(null);
    setUpdatingId(row.id);
    try {
      await setMemberRole(row.id, row.email.includes('@') ? row.email : null, role);
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, role, isAdmin: role === 'admin' } : r)));
      if (row.isAdmin !== (role === 'admin')) {
        void auditLog.record({ action: role === 'admin' ? 'admin.grant' : 'admin.revoke', target: row.email ?? row.id });
      }
    } catch {
      setRoleError(`Couldn't change ${row.email}'s role. Check your connection and try again.`);
    } finally {
      setUpdatingId(null);
    }
  };

  // Admin is the one role worth a second look, either way.
  const pickRole = (row: UserRow, role: Role) => {
    if (role === row.role) return;
    if (role === 'admin' || row.role === 'admin') setAdminTarget({ row, role });
    else void changeRole(row, role);
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteUserAndData(deleteTarget.id);
      setRows((prev) => prev.filter((r) => r.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete user.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <SettingsBlock
      title="Members and roles"
      action={
        <TextAction onClick={() => void load()} disabled={loading} aria-label="Refresh users">
          Refresh
        </TextAction>
      }
    >

        <Input aria-label="Search by name or email"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name or email"
          classNames={FIELD_CLASSNAMES}
          className="my-3 max-w-md"
        />
        {roleError && <p className="mb-3 text-sm text-status-red">{roleError}</p>}

        {loading ? (
          <CrowdcadLoader className="h-6 w-6 text-accent" />
        ) : (
          <div className="max-h-[32rem] overflow-y-auto">
            {filtered.map((row) => (
              <div
                key={row.id}
                className="flex items-center justify-between gap-3 border-b border-surface-liner/60 py-2"
              >
                <div className="min-w-0">
                  <p className="text-sm text-surface-light truncate">{row.displayName || row.email}</p>
                  {row.displayName && <p className="text-xs text-surface-faint truncate">{row.email}</p>}
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {row.id === currentUser.uid ? (
                    <span className="text-xs text-surface-faint">(you)</span>
                  ) : (
                    <Button
                      isIconOnly
                      size="sm"
                      radius="full"
                      variant="light"
                      color="danger"
                      onPress={() => {
                        setDeleteError(null);
                        setDeleteTarget(row);
                      }}
                      aria-label={`Delete account for ${row.email}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  )}
                  <Select
                    size="sm"
                    className="w-36"
                    selectedKeys={new Set([row.role])}
                    disallowEmptySelection
                    onSelectionChange={(keys) => {
                      const next = Array.from(keys as Set<string>)[0];
                      if (next) pickRole(row, next as Role);
                    }}
                    isDisabled={updatingId === row.id || row.id === currentUser.uid}
                    aria-label={`Role for ${row.email}`}
                    classNames={{ trigger: FIELD_CLASSNAMES.inputWrapper }}
                    data-testid="member-role"
                  >
                    {ROLES.map((r) => (
                      <SelectItem key={r}>{ROLE_LABELS[r]}</SelectItem>
                    ))}
                  </Select>
                </div>
              </div>
            ))}
            {filtered.length === 0 && <p className="py-3 text-sm text-surface-faint">No users found.</p>}
          </div>
        )}

      {adminTarget && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <Card className="max-w-md w-full bg-surface-deepest border border-default-200">
            <CardBody className="p-6">
              <h3 className="text-xl font-semibold mb-2">
                {adminTarget.row.isAdmin ? 'Remove Admin Access?' : 'Grant Admin Access?'}
              </h3>
              <p className="text-surface-light/80 mb-4">
                {adminTarget.row.isAdmin
                  ? <>Are you sure? <span className="font-medium">{adminTarget.row.email}</span> will lose admin privileges and become a {ROLE_LABELS[adminTarget.role].toLowerCase()}.</>
                  : <>Are you sure? <span className="font-medium">{adminTarget.row.email}</span> will get full admin privileges.</>}
              </p>
              <div className="flex gap-3">
                <Button
                  onPress={() => changeRole(adminTarget.row, adminTarget.role)}
                  color={adminTarget.row.isAdmin ? 'danger' : 'default'}
                  className={adminTarget.row.isAdmin ? 'flex-1' : 'flex-1 bg-accent text-accent-foreground'}
                >
                  {adminTarget.row.isAdmin ? 'Remove Admin' : 'Make Admin'}
                </Button>
                <Button onPress={() => setAdminTarget(null)} variant="bordered" className="flex-1">
                  Cancel
                </Button>
              </div>
            </CardBody>
          </Card>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <Card className="max-w-md w-full bg-surface-deepest border border-status-red/30">
            <CardBody className="p-6">
              <h3 className="text-xl font-semibold text-status-red mb-2">Delete Account</h3>
              <p className={`text-surface-light/80 ${isPocketbaseBackend ? 'mb-4' : 'mb-2'}`}>
                This permanently deletes <span className="font-medium">{deleteTarget.email}</span>&apos;s
                venues, events, dispatch logs, and profile
                {isPocketbaseBackend ? ', including their sign-in account.' : '.'} This cannot be undone.
              </p>
              {!isPocketbaseBackend && (
                <p className="text-xs text-surface-faint mb-4">
                  Their sign-in account itself is not removed by this action (Firebase Auth doesn&apos;t
                  allow that from the app). You can remove it separately in the Firebase Console if needed.
                </p>
              )}
              {deleteError && <p className="text-sm text-status-red mb-4">{deleteError}</p>}
              <div className="flex gap-3">
                <Button
                  onPress={handleDeleteConfirm}
                  color="danger"
                  isDisabled={deleting}
                  isLoading={deleting}
                  className="flex-1"
                >
                  Delete Account &amp; Data
                </Button>
                <Button
                  onPress={() => setDeleteTarget(null)}
                  variant="bordered"
                  isDisabled={deleting}
                  className="flex-1"
                >
                  Cancel
                </Button>
              </div>
            </CardBody>
          </Card>
        </div>
      )}
    </SettingsBlock>
  );
}
