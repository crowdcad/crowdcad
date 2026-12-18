'use client';

import { useEffect, useState } from 'react';
import { SettingsBlock, TextAction } from '@/components/settings/blocks';
import type { ServiceUser } from '@/lib/services';
import EditProfileForm from './edit-profile-form';
import { useRole } from '@/hooks/useAdmin';
import { ROLE_LABELS } from '@/lib/roles';

export default function ProfileInfoSection({ user }: { user: ServiceUser }) {
  const [editing, setEditing] = useState(false);
  // The saved name, shown before the auth state catches up.
  const [savedName, setSavedName] = useState<string | null | undefined>(undefined);
  const displayName = savedName !== undefined ? savedName : user.displayName;
  const { role, loading: roleLoading } = useRole();

  // Old /profile/edit links land here with ?edit=1 and open the editor.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('edit') !== '1') return;
    setEditing(true);
    params.delete('edit');
    const rest = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}`);
  }, []);

  return (
    <SettingsBlock title="Profile" action={editing ? null : <TextAction onClick={() => setEditing(true)}>Edit Profile</TextAction>}>
        {editing ? (
          <div className="py-3">
            <EditProfileForm user={user} onClose={() => setEditing(false)} onSaved={setSavedName} />
          </div>
        ) : (
          <div className="border-b border-surface-liner/60 py-3">
            <div className="min-w-0">
              <p className="text-lg font-medium">{displayName || 'No display name'}</p>
              <p className="break-all text-surface-light/70">{user.email}</p>
              {!roleLoading && (
                <p className="mt-1 text-sm text-surface-faint" data-testid="profile-role">
                  Role: {ROLE_LABELS[role]}
                </p>
              )}
            </div>
          </div>
        )}
    </SettingsBlock>
  );
}
