'use client';

import React, { useState } from 'react';
import { Button, Input } from '@heroui/react';
import { authService, dbService, type ServiceUser } from '@/lib/services';
import HelpTip from '@/components/geo/HelpTip';
import { FORM_FIELD_CLASSNAMES } from '@/components/ui/fieldClassNames';

const inputClassNames = FORM_FIELD_CLASSNAMES;

/**
 * Edits the signed-in user's name and phone number in place, inside the profile card that shows them (formerly
 * the /profile/edit page, then a modal). Starts from the current values each time it is shown.
 */
export default function EditProfileForm({
  user,
  onClose,
  onSaved,
}: {
  user: ServiceUser;
  onClose: () => void;
  /** Called with the saved display name, so the page can show it at once. */
  onSaved?: (displayName: string | null) => void;
}) {
  const [displayName, setDisplayName] = useState(user.displayName ?? '');
  const [phone, setPhone] = useState(user.phoneNumber ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async () => {
    const currentUser = authService.currentUser;
    if (!currentUser) {
      setError('No authenticated user.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const name = displayName.trim() || null;
      await authService.updateProfile({ displayName: name });
      // Phone (and other profile metadata) lives in the users collection.
      await dbService.setDocument('users', currentUser.uid, { phoneNumber: phone.trim() || null }, { merge: true });
      onSaved?.(name);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      aria-labelledby="edit-profile-title"
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void handleSave();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !saving) onClose();
      }}
      data-testid="edit-profile-form"
    >
      <h2 id="edit-profile-title" className="text-lg font-semibold text-surface">
        Edit Profile
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Full name"
          labelPlacement="outside"
          size="lg"
          value={displayName}
          onValueChange={setDisplayName}
          placeholder="Your full name"
          classNames={inputClassNames}
          autoFocus
        />
        <Input
          label={
            <span className="inline-flex items-center gap-1">
              Phone number
              <HelpTip text="Phone numbers are saved to your profile document." />
            </span>
          }
          labelPlacement="outside"
          size="lg"
          type="tel"
          value={phone}
          onValueChange={setPhone}
          placeholder="+1 555 555 5555"
          classNames={inputClassNames}
        />
      </div>
      {error && <p className="text-sm text-status-red">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" onPress={onClose} isDisabled={saving} className="border border-status-red px-4 py-2 text-status-red hover:bg-status-red/10" variant="bordered">
          Cancel
        </Button>
        <Button type="submit" className="bg-accent px-4 py-2 text-accent-foreground hover:bg-accent/90" isLoading={saving}>
          Save Changes
        </Button>
      </div>
    </form>
  );
}
