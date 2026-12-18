'use client';
/**
 * The summary page's record actions, for the event's owner or an admin: place or release a legal hold (#42)
 * and export the full record as JSON (#41, offered in the summary's Export panel). Others see only whether a
 * hold is on.
 */
import { useState } from 'react';
import { usePermissions } from '@/hooks/usePermissions';
import { Lock, LockOpen } from '@/components/ui/icons';
import type { Event } from '@/app/types';
import { useAuth } from '@/hooks/useauth';
import { useAdmin } from '@/hooks/useAdmin';
import { useConfirmDialog } from '@/components/ui/confirmdialog';
import { downloadTextFile } from '@/lib/downloadFile';
import { exportEventRecord, setLegalHold } from '@/lib/records/client';

function useMayManage(event: Event) {
  const { user } = useAuth();
  const { isAdmin } = useAdmin();
  return !!user && (event.userId === user.uid || isAdmin);
}

/** The full record export: only for the owner or an admin who may export logs. */
export function useFullRecordExport(eventId: string, event: Event) {
  const { user } = useAuth();
  const canExport = usePermissions().can('exportEventLogs');
  const allowed = useMayManage(event) && canExport;
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const exportRecord = async () => {
    setExporting(true);
    setError(null);
    try {
      const { fileName, json } = await exportEventRecord(eventId, user?.email ?? user?.uid ?? '');
      downloadTextFile(fileName, json, 'application/json;charset=utf-8');
    } catch (err) {
      console.error('Full record export failed:', err);
      setError("Couldn't export the full record.");
    } finally {
      setExporting(false);
    }
  };
  return { allowed, exportRecord, exporting, error };
}

/** The legal hold: a lock button for the owner or an admin, and a "Legal hold" tag for everyone while it's on. */
export default function LegalHoldButton({ eventId, event, onHoldChange }: { eventId: string; event: Event; onHoldChange: (held: boolean) => void }) {
  const { user } = useAuth();
  const mayManage = useMayManage(event);
  const { confirm, dialog } = useConfirmDialog();
  const held = event.legalHold === true;

  const toggleHold = () =>
    confirm(
      held
        ? {
            title: 'Release legal hold?',
            message: 'The event can then be deleted, and retention deletes it once its time has passed.',
            confirmLabel: 'Release hold',
            onConfirm: async () => {
              await setLegalHold({ id: eventId, name: event.name }, false, user?.email ?? '');
              onHoldChange(false);
            },
          }
        : {
            title: 'Place legal hold?',
            message: "Nobody can delete the event while it's held, and retention keeps it.",
            confirmLabel: 'Place hold',
            onConfirm: async () => {
              await setLegalHold({ id: eventId, name: event.name }, true, user?.email ?? '');
              onHoldChange(true);
            },
          },
    );

  const label = held ? 'Release legal hold' : 'Place legal hold';
  return (
    <>
      {held && (
        <span className="text-sm font-semibold uppercase tracking-wider text-status-yellow" data-testid="legal-hold-chip">
          Legal hold
        </span>
      )}
      {mayManage && (
        <button
          type="button"
          onClick={toggleHold}
          aria-label={label}
          title={held ? 'Legal hold is on: click to release it' : 'Legal hold: stops this event from being deleted, by hand or by retention'}
          className={`flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
            held ? 'border-status-yellow/60 bg-status-yellow/15 text-status-yellow hover:bg-status-yellow/25' : 'border-surface-liner bg-surface-deep text-surface-faint hover:text-surface-light'
          }`}
          data-testid="legal-hold-toggle"
        >
          {held ? <Lock className="h-[18px] w-[18px]" /> : <LockOpen className="h-[18px] w-[18px]" />}
        </button>
      )}
      {dialog}
    </>
  );
}
