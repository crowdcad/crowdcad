'use client';

import { useMemo, useState } from 'react';
import { Button } from '@heroui/react';
import { toast } from 'react-toastify';
import type { Call, Event } from '@/app/types';
import { dbService } from '@/lib/services';
import {
  COMPLAINT_CATEGORIES,
  callsPerThousand,
  complaintCategoryCounts,
  complaintCategoryLabel,
  complaintReviewRows,
  withComplaintCategory,
  type ComplaintCategoryId,
} from '@/lib/complaintCategories';
import { GRID_CELL, GRID_WRAPPER } from './summaryGrid';

/**
 * Calls by chief-complaint category, worked out from what dispatchers typed (src/lib/complaintCategories.ts), and a
 * review that corrects them after the event: one choice applies to every call with the same wording.
 */
export default function ComplaintCategories({ eventId, event, onCallsChange }: { eventId: string; event: Event; onCallsChange: (calls: Call[]) => void }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const calls = useMemo(() => event.calls || [], [event.calls]);
  const counts = useMemo(() => complaintCategoryCounts(calls), [calls]);
  const rows = useMemo(() => complaintReviewRows(calls), [calls]);
  const toReview = rows.filter((r) => !r.reviewed && r.guess.confidence !== 'high').length;
  const max = counts[0]?.count ?? 0;

  if (!calls.length) return null;

  const setCategory = async (key: string, callIds: string[], category: ComplaintCategoryId | null) => {
    setSaving(key);
    try {
      let next: Call[] = calls;
      await dbService.runTransaction(async (tx) => {
        const snap = await tx.get<Event>('events', eventId);
        if (!snap.exists || !snap.data) throw new Error('Event does not exist');
        next = withComplaintCategory(snap.data.calls || [], callIds, category);
        tx.update('events', eventId, { calls: next });
      });
      onCallsChange(next);
    } catch (error) {
      console.error('Saving a complaint category failed:', error);
      toast.error("Couldn't save the category. Please try again.");
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className={`${GRID_WRAPPER} ${GRID_CELL}`} data-testid="complaint-categories">
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <div>
          <span className="font-semibold">Chief Complaints</span>
          <div className="text-sm text-surface-faint">
            Sorted from what was typed on each call{toReview > 0 ? ` · ${toReview} wording${toReview === 1 ? '' : 's'} to check` : ''}
          </div>
        </div>
        <Button size="sm" radius="full" variant="flat" onPress={() => setOpen((v) => !v)} data-testid="complaint-review-toggle">
          {open ? 'Done' : 'Review'}
        </Button>
      </div>

      <div className="space-y-1.5 px-4 pb-4">
        {counts.map((c) => (
          <div key={c.id} className="flex items-center gap-3 text-sm">
            <span className="w-44 shrink-0 truncate">{c.label}</span>
            <div className="h-3 flex-1 bg-surface-deepest">
              <div className={`h-full ${c.id === 'unclassified' ? 'bg-surface-liner' : 'bg-accent'}`} style={{ width: `${(c.count / max) * 100}%` }} />
            </div>
            <span className="w-10 text-right font-mono">{c.count}</span>
          </div>
        ))}
      </div>

      {open && (
        <div className="border-t border-surface-liner/70 px-4 py-3" data-testid="complaint-review">
          <p className="mb-2 text-sm text-surface-faint">
            Calls with the same wording are grouped; a choice applies to all of them. Uncertain ones come first.
          </p>
          <div className="divide-y divide-surface-liner/50">
            {rows.map((row) => {
              const key = row.callIds.join(',');
              return (
                <div key={key} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold">{row.text}</span>
                    <span className="text-surface-faint"> · {row.callIds.length} call{row.callIds.length === 1 ? '' : 's'}</span>
                    {!row.reviewed && (
                      <div className="text-xs text-surface-faint">
                        {row.guess.confidence === 'none'
                          ? 'No match'
                          : `Guessed from "${row.guess.matched.join('", "')}"${row.guess.confidence === 'low' ? ' (unsure)' : ''}`}
                      </div>
                    )}
                  </div>
                  <select
                    aria-label={`Category for ${row.text}`}
                    className="border border-surface-liner bg-surface-deepest px-2 py-1 text-surface-light"
                    value={row.category === 'mixed' ? '' : row.category}
                    disabled={saving === key}
                    onChange={(e) => void setCategory(key, row.callIds, e.target.value as ComplaintCategoryId)}
                  >
                    {row.category === 'mixed' && <option value="">Mixed</option>}
                    {COMPLAINT_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <span className="w-20 text-xs text-surface-faint">
                    {row.reviewed ? (
                      <button type="button" className="underline" onClick={() => void setCategory(key, row.callIds, null)} title={`Back to the guess: ${complaintCategoryLabel(row.guess.category)}`}>
                        Set · undo
                      </button>
                    ) : (
                      'Guessed'
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/** The summary's attendance box: typed after the event, it gives calls per 1,000 attendees. */
export function AttendanceCell({ eventId, event, onChange, className }: { eventId: string; event: Event; onChange: (attendance: number | undefined) => void; className: string }) {
  const [draft, setDraft] = useState(event.attendance ? String(event.attendance) : '');
  const perThousand = callsPerThousand(event.calls?.length ?? 0, event.attendance ?? undefined);

  const save = async () => {
    const value = Number(draft.replace(/[,\s]/g, ''));
    const attendance = Number.isFinite(value) && value > 0 ? Math.round(value) : undefined;
    if (attendance === (event.attendance ?? undefined)) return;
    try {
      await dbService.updateDocument('events', eventId, { attendance: attendance ?? null });
      onChange(attendance);
    } catch (error) {
      console.error('Saving attendance failed:', error);
      toast.error("Couldn't save the attendance. Please try again.");
    }
  };

  return (
    <div className={`${className} p-6`}>
      <div className="text-sm opacity-70">Calls per 1,000 attendees</div>
      <div className="mt-1 text-6xl font-extrabold leading-none md:text-7xl" data-testid="calls-per-thousand">
        {perThousand ?? '—'}
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <span className="opacity-70">Attendance</span>
        <input
          inputMode="numeric"
          className="w-28 border border-surface-liner bg-surface-deepest px-2 py-1 text-surface-light"
          placeholder="e.g. 42000"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void save()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
          data-testid="attendance-input"
        />
      </label>
    </div>
  );
}
