'use client';

import { useState } from 'react';
import { Checkbox } from '@heroui/react';
import { SettingsBlock } from './blocks';
import { useRolePermissions } from '@/hooks/usePermissions';
import { PERMISSIONS, ROLE_LABELS, STAFF_ROLES, saveRolePermissions, type Permission, type RolePermissions, type StaffRole } from '@/lib/roles';

/** Settings > Roles: what supervisors, dispatchers and responders may do. Admins can always do everything. */
export default function RolePermissionsSection() {
  const { permissions, loading } = useRolePermissions();
  // A change shows at once and stays shown while it saves; the live record takes over after.
  const [pending, setPending] = useState<RolePermissions | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = pending ?? permissions;

  const toggle = async (role: StaffRole, permission: Permission, on: boolean) => {
    const next: RolePermissions = { ...shown, [role]: { ...shown[role], [permission]: on } };
    setPending(next);
    setError(null);
    try {
      await saveRolePermissions(next);
    } catch {
      setError("Couldn't save that change. Check your connection and try again.");
    } finally {
      setPending(null);
    }
  };

  return (
    <SettingsBlock
      title="Role permissions"
      description="New accounts are responders. Set someone's role under People. Admins can always do everything."
      testId="role-permissions"
    >
        {error && <p className="mt-2 text-sm text-status-red">{error}</p>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs font-semibold uppercase tracking-wider text-surface-faint">
                <th className="py-2 font-semibold">
                  <span className="sr-only">Permission</span>
                </th>
                {STAFF_ROLES.map((role) => (
                  <th key={role} className="w-28 py-2 text-center font-semibold">
                    {ROLE_LABELS[role]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PERMISSIONS.map((p) => (
                <tr key={p.key} className="border-t border-surface-liner/60">
                  <td className="py-2.5 pr-4">
                    <span className="font-medium text-surface-light">{p.label}</span>
                    <span className="text-surface-faint"> · {p.hint}</span>
                  </td>
                  {STAFF_ROLES.map((role) => (
                    <td key={role} className="py-2.5 text-center">
                      <Checkbox
                        size="sm"
                        isSelected={shown[role][p.key]}
                        isDisabled={loading || pending !== null}
                        onValueChange={(on) => void toggle(role, p.key, on)}
                        aria-label={`${ROLE_LABELS[role]}: ${p.label}`}
                        classNames={{ base: 'm-0 justify-center', wrapper: 'mr-0 after:bg-accent' }}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
    </SettingsBlock>
  );
}
