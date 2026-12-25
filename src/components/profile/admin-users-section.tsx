'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button, Card, CardBody, Input, Select, SelectItem } from '@heroui/react';
import { SettingsBlock, TextAction } from '@/components/settings/blocks';
import { KeyRound, Trash2 } from '@/components/ui/icons';
import { auditLog, authService, dbService, isPocketbaseBackend, ServiceError } from '@/lib/services';
import { currentAuthToken } from '@/lib/services/apiToken';
import { ACCOUNT_SERVER_UNAVAILABLE, callAccount } from '@/lib/accountApi';
import { emailTrust, type EmailTrust } from '@/lib/emailTrust';
import type { Event } from '@/app/types';
import { deleteEvent } from '@/lib/records/client';
import type { UserDoc } from '@/lib/userDoc';
import type { ServiceUser } from '@/lib/services';
import { FIELD_CLASSNAMES } from '@/components/ui/fieldClassNames';
import CrowdcadLoader from '@/components/ui/crowdcad-loader';
import MemberSignInHelp from './member-sign-in-help';
import { ROLE_LABELS, ROLES, roleOf, setMemberRole, type Role } from '@/lib/roles';

interface UserRow {
  id: string;
  email: string;
  displayName: string;
  isAdmin: boolean;
  role: Role;
  /** Whether the address is known to be theirs (src/lib/emailTrust.ts). */
  trust: EmailTrust;
}

const TRUST_NOTE: Partial<Record<EmailTrust, string>> = {
  approved: 'Address approved by an admin',
  before: 'Address not confirmed. Keeps shared access from before this was checked.',
  waiting: "Address not confirmed. Can't open what's shared with it.",
};

function toRow(id: string, data: UserDoc & Record<string, unknown>): UserRow {
  return {
    id,
    email: (data.email as string) || '(no email on record)',
    displayName: (data.displayName as string) || (data.name as string) || '',
    isAdmin: Boolean(data.isAdmin),
    role: roleOf(data, true),
    trust: emailTrust(data),
  };
}

/** A person's account: not an integration's (any other `role`, e.g. a server's sign-in). */
const isPerson = (data: Record<string, unknown>) =>
  data.isAdmin === true || data.role === undefined || data.role === null || ['', ...ROLES].includes(data.role as string);

/** An address nobody has looked at, on an account that has one. Admins open everything, shared with them or not. */
const isUnchecked = (row: UserRow) => row.role !== 'admin' && (row.trust === 'waiting' || row.trust === 'before') && row.email.includes('@');

/** Deletes everything a user owns (venues, events, dispatch logs) plus their `users/{id}` doc.
 *  Events go through deleteEvent, so everything kept for them goes too; one on legal hold stops the
 *  whole deletion before anything is removed, so the account stays for the held record.
 *  On PocketBase, the `users` record is the sign-in account. On Firebase the server deletes that
 *  account (/api/account), before the record, so a try that stops halfway can be repeated.
 *  Answers whether the sign-in account is gone: a server without Firebase credentials can't. */
async function deleteUserAndData(userId: string): Promise<boolean> {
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

  let accountGone = true;
  if (!isPocketbaseBackend) {
    try {
      await callAccount({ action: 'deleteMember', userId }, await currentAuthToken());
    } catch (err) {
      if (!(err instanceof ServiceError && err.code === ACCOUNT_SERVER_UNAVAILABLE)) throw err;
      accountGone = false;
    }
  }
  await dbService.deleteDocument('users', userId);
  void auditLog.record({ action: 'admin.deleteUser', target: userId, detail: `${venues.length} venues, ${events.length} events` });
  return accountGone;
}

export default function AdminUsersSection({ currentUser }: { currentUser: ServiceUser }) {
  const [rows, setRows] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [onlyUnchecked, setOnlyUnchecked] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  /** An Admin grant or removal waiting for confirmation: who, and the role they'd have. */
  const [adminTarget, setAdminTarget] = useState<{ row: UserRow; role: Role } | null>(null);
  const [roleError, setRoleError] = useState<string | null>(null);
  /** The server lets an admin help someone back in (PocketBase with pb_hooks/two-step.pb.js). */
  const [canHelp, setCanHelp] = useState(false);
  const [helpTarget, setHelpTarget] = useState<UserRow | null>(null);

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
    authService.memberHelp?.available().then(setCanHelp, () => setCanHelp(false));
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(
      (r) => (!onlyUnchecked || isUnchecked(r)) && (r.email.toLowerCase().includes(q) || r.displayName.toLowerCase().includes(q)),
    );
  }, [rows, search, onlyUnchecked]);
  const unchecked = rows.filter(isUnchecked).length;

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

  const setApproval = async (row: UserRow, approve: boolean) => {
    setRoleError(null);
    setUpdatingId(row.id);
    const approvedEmail = approve ? row.email.toLowerCase() : '';
    try {
      await dbService.updateDocument('users', row.id, { approvedEmail });
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, trust: approve ? 'approved' : 'waiting' } : r)));
      void auditLog.record({ action: approve ? 'admin.approveEmail' : 'admin.unapproveEmail', target: row.email });
    } catch {
      setRoleError(`Couldn't change ${row.email}. Check your connection and try again.`);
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
      const accountGone = await deleteUserAndData(deleteTarget.id);
      if (!accountGone) {
        setRoleError(`${deleteTarget.email}'s data is deleted, but this server has no Firebase credentials to delete the sign-in account. Delete it in the Firebase console, under Authentication.`);
      }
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
        {(unchecked > 0 || onlyUnchecked) && (
          <p className="mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm text-surface-light/80">
            <span>
              {unchecked} {unchecked === 1 ? 'address is' : 'addresses are'} not confirmed. Approve one only if you know it&apos;s that person&apos;s account.
            </span>
            <TextAction onClick={() => setOnlyUnchecked((v) => !v)}>{onlyUnchecked ? 'Show everyone' : 'Show only these'}</TextAction>
          </p>
        )}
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
                  {TRUST_NOTE[row.trust] && row.role !== 'admin' && row.email.includes('@') && (
                    <p className="text-xs text-surface-faint">
                      {TRUST_NOTE[row.trust]}{' '}
                      {row.id !== currentUser.uid && (
                        <span className="ml-2 inline-flex gap-x-3">
                          {row.trust !== 'approved' && (
                            <button type="button" className="font-semibold text-accent underline-offset-4 hover:underline disabled:opacity-50" disabled={updatingId === row.id} onClick={() => void setApproval(row, true)} aria-label={`Approve ${row.email}`}>
                              Approve
                            </button>
                          )}
                          {row.trust !== 'waiting' && (
                            <button type="button" className="font-semibold text-accent underline-offset-4 hover:underline disabled:opacity-50" disabled={updatingId === row.id} onClick={() => void setApproval(row, false)} aria-label={`Stop shared access for ${row.email}`}>
                              Stop shared access
                            </button>
                          )}
                        </span>
                      )}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {row.id === currentUser.uid ? (
                    <span className="text-xs text-surface-faint">(you)</span>
                  ) : (
                    <>
                      {canHelp && (
                        <Button
                          isIconOnly
                          size="sm"
                          radius="full"
                          variant="light"
                          onPress={() => setHelpTarget(row)}
                          aria-label={`Help ${row.email} sign in`}
                          title="Forgot password or lost phone"
                        >
                          <KeyRound className="w-4 h-4" />
                        </Button>
                      )}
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
                    </>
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

      {helpTarget && <MemberSignInHelp member={helpTarget} onClose={() => setHelpTarget(null)} />}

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
              <p className="mb-4 text-surface-light/80">
                This permanently deletes <span className="font-medium">{deleteTarget.email}</span>&apos;s
                venues, events, dispatch logs, profile and sign-in account. This cannot be undone.
              </p>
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
