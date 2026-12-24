'use client';

import React, { useMemo } from 'react';
import { Button } from '@heroui/react';
import type { Call } from '@/app/types';
import DropPanel from '@/components/ui/overlay/DropPanel';

const CLOSED_STATUSES = ['Delivered', 'Refusal', 'NMM', 'Treat and Release', 'Resolved'];

type DuplicateCallModalProps = {
  duplicateCallId: string;
  calls: Call[];
  callDisplayNumberMap: Map<string, number>;
  onSelectOriginal: (duplicateCallId: string, originalCallId: string) => void;
  onClose: () => void;
};

/** Picks which still-open call a call marked "duplicate" duplicates. */
export default function DuplicateCallModal({
  duplicateCallId,
  calls,
  callDisplayNumberMap,
  onSelectOriginal,
  onClose,
}: DuplicateCallModalProps) {
  const candidates = useMemo(
    () =>
      calls
        .filter(call => call.id !== duplicateCallId && !CLOSED_STATUSES.includes(call.status))
        .sort((a, b) => parseInt(a.id) - parseInt(b.id)),
    [calls, duplicateCallId]
  );

  return (
    <DropPanel
      isOpen
      onClose={onClose}
      title="Select Original Call"
      width="xl"
      testId="duplicate-call-panel"
      footer={
        <Button size="sm" variant="flat" onPress={onClose}>
          Cancel
        </Button>
      }
    >
      <p className="text-sm text-surface-light">Call #{callDisplayNumberMap.get(duplicateCallId)} is a duplicate of which call?</p>
      {candidates.length === 0 ? (
        <p className="py-2 text-sm text-surface-faint">No active calls available to mark as original.</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-surface-deep text-left text-xs text-surface-faint">
            <tr>
              <th className="py-1 pr-2 font-semibold">#</th>
              <th className="py-1 pr-2 font-semibold">Chief Complaint</th>
              <th className="py-1 pr-2 font-semibold">Age/Sex</th>
              <th className="py-1 pr-2 font-semibold">Location</th>
              <th className="relative py-1"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {candidates.map((call) => (
              <tr key={call.id} className="border-t border-surface-liner hover:bg-surface-liner/40">
                <td className="py-1.5 pr-2 font-mono tabular-nums">{callDisplayNumberMap.get(call.id)}</td>
                <td className="py-1.5 pr-2">{call.chiefComplaint || 'N/A'}</td>
                <td className="py-1.5 pr-2 whitespace-nowrap">{[call.age, call.gender].filter(Boolean).join(' ') || 'N/A'}</td>
                <td className="py-1.5 pr-2">{call.location || 'N/A'}</td>
                <td className="py-1.5 text-right">
                  <Button size="sm" onPress={() => onSelectOriginal(duplicateCallId, call.id)} className="h-7 min-w-0 bg-status-card-red px-3 text-status-on-red hover:opacity-90">
                    Select
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </DropPanel>
  );
}
