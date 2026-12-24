'use client';
import { useCallback } from 'react';
import { useConfirmDialog } from '@/components/ui/confirmdialog';
import { countAllWaiting } from '@/lib/offline/dispatchOutbox';

/** Signs out, asking first while board changes made on this computer still wait to be sent. */
export function useSignOutCheck() {
  const { confirm, dialog } = useConfirmDialog();
  const askToSignOut = useCallback(
    (signOut: () => Promise<void>) => {
      const waiting = countAllWaiting();
      if (!waiting) return void signOut();
      confirm({
        title: 'Sign out with unsent changes?',
        message: `${waiting} change${waiting === 1 ? " hasn't" : "s haven't"} been sent yet. They stay on this computer and go out when someone signs in here and opens the event.`,
        confirmLabel: 'Sign out',
        onConfirm: signOut,
        blocking: true,
      });
    },
    [confirm],
  );
  return { askToSignOut, dialog };
}
