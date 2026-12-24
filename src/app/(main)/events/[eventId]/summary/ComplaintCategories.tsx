'use client';

import { useMemo, useState } from 'react';
import { Button, Select, SelectItem } from '@heroui/react';
import { Undo2 } from '@/components/ui/icons';
import { useComplaintCategories } from '@/hooks/useComplaintCategories';
import { toast } from 'react-toastify';
import type { Call, Event } from '@/app/types';
import { dbService } from '@/lib/services';
import {
  callsPerThousand,
  formatPerThousand,
  complaintCategoryCounts,
  complaintCategoryLabel,
  complaintReviewRows,
  trackedCategories,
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
  const config = useComplaintCategories();
  const calls = useMemo(() => event.calls || [], [event.calls]);
  const counts = useMemo(() => complaintCategoryCounts(calls, config), [calls, config]);
  const rows = useMemo(() => complaintReviewRows(calls, config), [calls, config]);
  const options = useMemo(() => trackedCategories(config), [config]);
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
                  <Select
                    aria-label={`Category for ${row.text}`}
                    size="sm"
                    radius="lg"
                    className="w-56"
                    placeholder="Mixed"
                    selectedKeys={row.category === 'mixed' ? new Set<string>() : new Set([row.category])}
                    disallowEmptySelection
                    isDisabled={saving === key}
                    onSelectionChange={(keys) => {
                      const next = Array.from(keys as Set<string>)[0];
                      if (next && next !== row.category) void setCategory(key, row.callIds, next as ComplaintCategoryId);
                    }}
                    data-testid={`complaint-review-category-${row.text}`}
                  >
                    {[...options, ...(row.category !== 'mixed' && !options.some((o) => o.id === row.category) ? [{ id: row.category, label: complaintCategoryLabel(row.category, config) }] : [])].map((c) => (
                      <SelectItem key={c.id}>{c.label}</SelectItem>
                    ))}
                  </Select>
                  <span className="w-20 text-xs text-surface-faint">
                    {row.reviewed ? (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 hover:text-surface-light"
                        onClick={() => void setCategory(key, row.callIds, null)}
                        title={`Undo: back to the guess, ${complaintCategoryLabel(row.guess.category, config)}`}
                        aria-label={`Undo: back to the guess, ${complaintCategoryLabel(row.guess.category, config)}`}
                        data-testid={`complaint-review-undo-${row.text}`}
                      >
                        Set
                        <Undo2 className="h-3.5 w-3.5" aria-hidden />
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
    <div className={`${className} p-4`}>
      <div className="font-mono text-3xl font-bold leading-none text-surface-light" data-testid="calls-per-thousand">
        {formatPerThousand(perThousand)}
      </div>
      <div className="mt-1.5 text-xs text-surface-faint">Calls per 1,000 attendees</div>
      <label className="mt-2 flex flex-wrap items-center gap-2 text-xs print:hidden">
        <span className="text-surface-faint">Attendance</span>
        <input
          inputMode="numeric"
          className="w-24 border border-surface-liner bg-transparent px-2 py-0.5 text-sm text-surface-light"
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
