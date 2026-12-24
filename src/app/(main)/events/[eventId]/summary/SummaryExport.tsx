'use client';

import { useEffect, useRef, useState } from 'react';
import { Switch } from '@heroui/react';
import type { Event } from '@/app/types';
import { Download } from '@/components/ui/icons';
import { useComplaintCategories } from '@/hooks/useComplaintCategories';
import { useFullRecordExport } from '@/components/records/eventrecordactions';
import { buildDetailRows, buildExportFilename, DEFAULT_EXPORT_OPTIONS, toCsv, type ExportLogOptions } from '@/lib/exportLog';
import { downloadTextFile } from '@/lib/downloadFile';
import { auditLog } from '@/lib/services';

type Tab = 'report' | 'figures' | 'log' | 'record';

/** The anonymized call log in one switch: age bands, rounded times, no notes or team names. */
const ANONYMIZED: ExportLogOptions = { ...DEFAULT_EXPORT_OPTIONS, ageMode: 'bucketed', timeMode: 'rounded', includeNotes: false, includeTeam: false };

/**
 * The summary's one Export button: a panel with a tab per kind of export (the report, the figures, the call
 * log, the full record), what each one holds, and one Download button. Anonymize applies to the call log.
 */
export default function SummaryExport({
  eventId,
  event,
  onFigures,
  onCallLog,
  onTestingData,
  onMoreLogOptions,
  canExportLogs,
}: {
  eventId: string;
  event: Event;
  /** Every figure as one picture; only when a pack draws figures. */
  onFigures?: () => Promise<void>;
  onCallLog: () => void;
  /** The testing data's CSV, when the event has any. */
  onTestingData?: () => void;
  /** Opens the call log's full anonymize options. */
  onMoreLogOptions: () => void;
  canExportLogs: boolean;
}) {
  const record = useFullRecordExport(eventId, event);
  const categories = useComplaintCategories();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [anonymize, setAnonymize] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const tabs: { id: Tab; label: string }[] = [
    { id: 'report', label: 'Report' },
    ...(onFigures ? [{ id: 'figures' as const, label: 'Figures' }] : []),
    ...(canExportLogs ? [{ id: 'log' as const, label: 'Call log' }] : []),
    ...(record.allowed ? [{ id: 'record' as const, label: 'Full record' }] : []),
  ];
  const [tab, setTab] = useState<Tab>('report');
  const current = tabs.some((t) => t.id === tab) ? tab : 'report';

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const exportAnonymized = () => {
    downloadTextFile(buildExportFilename(event.name, 'detail'), toCsv(buildDetailRows(event, ANONYMIZED, categories)), 'text/csv;charset=utf-8;');
    void auditLog.record({ action: 'event.export', eventId: event.id, target: event.name, detail: 'detail CSV' });
  };

  const panel: Record<Tab, { about: string; includes: string; format: string; action: string; run: () => void | Promise<void> }> = {
    report: {
      about: 'The summary as a PDF for organizers and permits. Opens the print dialog: pick Save as PDF.',
      includes: 'headline numbers, every chart and table on this page',
      format: 'PDF',
      action: 'Download report',
      run: () => {
        setOpen(false);
        // After the panel closes, so it isn't in the printout.
        setTimeout(() => window.print(), 50);
      },
    },
    figures: {
      about: 'Every chart on one picture, for slides and reports.',
      includes: 'each figure with its title',
      format: 'PNG',
      action: 'Download figures',
      run: () => onFigures?.(),
    },
    log: {
      about: anonymize ? 'One row per call, nothing that names a patient or a team.' : 'Every call and its log, for your own records.',
      includes: anonymize ? 'age bands, times rounded to 30 minutes, no notes or team names' : 'calls, times, teams, notes and zones',
      format: 'CSV',
      action: 'Download call log',
      run: anonymize ? exportAnonymized : onCallLog,
    },
    record: {
      about: 'Everything kept for the event, for a records request or your archive.',
      includes: 'the event, every call and log, and its audit trail',
      format: 'JSON',
      action: 'Download full record',
      run: record.exportRecord,
    },
  };
  const p = panel[current];

  const download = async () => {
    setBusy(true);
    try {
      await p.run();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={rootRef} className="relative print:hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="flex h-10 items-center gap-2.5 rounded-full bg-accent px-4 text-sm font-bold uppercase tracking-wider text-accent-foreground hover:bg-accent/90"
        data-testid="summary-export"
      >
        <Download className="h-4 w-4" />
        Export
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Export"
          className="absolute right-0 top-full z-50 mt-2 w-[min(520px,calc(100vw-2rem))] border border-surface-liner bg-surface-deep shadow-2xl"
          data-testid="summary-export-panel"
        >
          <div className="grid border-b border-surface-liner" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }} role="tablist">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={current === t.id}
                onClick={() => setTab(t.id)}
                className={`border-b-2 px-2 py-3 text-sm font-semibold transition-colors [&:not(:last-child)]:border-r [&:not(:last-child)]:border-r-surface-liner ${
                  current === t.id ? 'border-b-accent bg-accent/10 text-surface-light' : 'border-b-transparent text-surface-faint hover:text-surface-light'
                }`}
                data-testid={`summary-export-tab-${t.id}`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-3.5 px-4 py-4">
            <p className="text-sm text-surface-faint">{p.about}</p>
            {current === 'log' && (
              <div className="flex items-center justify-between gap-4 border-t border-surface-liner pt-3">
                <div>
                  <div className="font-semibold text-surface-light">Anonymize</div>
                  <div className="text-sm text-surface-faint">
                    For sharing outside your team.{' '}
                    <button
                      type="button"
                      className="text-accent underline-offset-4 hover:underline"
                      onClick={() => {
                        setOpen(false);
                        onMoreLogOptions();
                      }}
                    >
                      More options
                    </button>
                  </div>
                </div>
                <Switch
                  isSelected={anonymize}
                  onValueChange={setAnonymize}
                  aria-label="Anonymize"
                  classNames={{ wrapper: 'group-data-[selected=true]:bg-accent' }}
                  data-testid="summary-export-anonymize"
                />
              </div>
            )}
            <div className="flex items-center justify-between gap-4 border-t border-surface-liner pt-3 text-sm">
              <span className="text-surface-faint">
                Includes: <span className="text-surface-light">{p.includes}</span>
              </span>
              <span className="font-mono text-xs text-surface-faint">{p.format}</span>
            </div>
            {current === 'record' && record.error && (
              <p className="text-sm text-status-red" role="alert">
                {record.error}
              </p>
            )}
            <div className="flex items-center justify-between gap-4">
              {current === 'log' && onTestingData ? (
                <button type="button" className="text-sm font-semibold uppercase tracking-wider text-accent underline-offset-4 hover:underline" onClick={onTestingData}>
                  Testing data (CSV)
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => void download()}
                disabled={busy || (current === 'record' && record.exporting)}
                className="flex h-10 items-center rounded-full bg-accent px-4 text-sm font-bold uppercase tracking-wider text-accent-foreground hover:bg-accent/90 disabled:opacity-50"
                data-testid="summary-export-download"
              >
                {p.action}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
