'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, Clock } from '@/components/ui/icons';
import { TextAction } from '@/components/settings/blocks';
import { moduleProgress, onProgressChange, readProgress, resetProgress, type TrainingProgress } from '@/training/progress';
import { moduleNumber, moduleSeconds, previewModulesShown, trackSeconds, visibleModules, visibleTracks } from '@/training/registry';
import { formatDuration } from '@/training/text';
import type { TrainingModule } from '@/training/types';

/**
 * The /training catalog: tracks in order, each a grid of its modules (the boxy grid: cells share their border
 * lines and tint on hover), each with its estimated time and this browser's progress.
 */

function useProgress(): TrainingProgress {
  const [progress, setProgress] = useState<TrainingProgress>({});
  useEffect(() => {
    setProgress(readProgress());
    return onProgressChange(() => setProgress(readProgress()));
  }, []);
  return progress;
}

/** Where a module stands for this browser, as a word and a fraction for its bar. */
function moduleState(module: TrainingModule, progress: TrainingProgress) {
  const p = moduleProgress(progress, module.id, module.version);
  const total = module.steps.length;
  const done = p?.done.length ?? 0;
  if (p?.completedAt) return { label: 'Done', frac: 1, complete: true };
  if (done > 0) return { label: `${done} of ${total} steps`, frac: total ? Math.min(1, done / total) : 0, complete: false };
  return { label: 'Not started', frac: 0, complete: false };
}

/** One module: a cell of the track's grid, sharing its borders with the cells around it. */
function ModuleCell({ module, progress }: { module: TrainingModule; progress: TrainingProgress }) {
  const state = moduleState(module, progress);
  return (
    <Link
      href={`/training/${module.id}`}
      data-testid={`training-module-${module.id}`}
      className="group relative flex min-h-[132px] flex-col gap-2 border-b border-r border-surface-liner p-4 transition-colors hover:bg-surface-deep"
    >
      <div className="flex items-center justify-between gap-3 text-xs uppercase tracking-wider text-surface-faint">
        <span className="font-mono">Module {moduleNumber(module)}</span>
        {module.release === 'preview' && <span className="text-status-yellow">Preview</span>}
      </div>
      <span className="text-lg font-semibold leading-snug text-surface-light group-hover:text-accent">{module.title}</span>
      <div className="mt-auto flex items-center justify-between gap-3 text-sm text-surface-faint">
        <span className="flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5" />
          {formatDuration(moduleSeconds(module))}
        </span>
        <span
          className={`flex items-center gap-1.5 ${state.complete ? 'text-status-green' : ''}`}
          data-testid="training-progress-check"
          aria-label={state.complete ? 'Completed' : state.label}
        >
          {state.complete && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
          {state.label}
        </span>
      </div>
      {/* Progress along the cell's foot. */}
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5">
        <span className={`block h-full ${state.complete ? 'bg-status-green' : 'bg-accent'}`} style={{ width: `${state.frac * 100}%` }} />
      </span>
    </Link>
  );
}

export default function TrainingCatalog() {
  const progress = useProgress();
  const tracks = visibleTracks();
  const all = visibleModules();
  const completed = all.filter((m) => moduleProgress(progress, m.id, m.version)?.completedAt).length;
  const totalSec = all.reduce((s, m) => s + moduleSeconds(m), 0);

  return (
    <main className="min-h-[calc(100dvh-3.5rem)] bg-surface-deepest px-4 text-surface-light md:px-8">
      <div className="mx-auto w-full max-w-[1600px] py-8">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 border-b border-surface-liner pb-4">
          <div className="min-w-0">
            <h1 className="text-3xl font-bold">Learn the dispatch interface by using it</h1>
            <p className="mt-1 max-w-[720px] text-surface-faint">
              Learn to use the dispatch interface with practice data, step by step. These interactive instructions can also be
              accessed during a live event using the help button.
            </p>
          </div>
          <div className="flex gap-8 text-sm">
            <div>
              <div className="font-mono text-2xl font-bold text-surface-light">{formatDuration(totalSec)}</div>
              <div className="text-xs uppercase tracking-wider text-surface-faint">Total</div>
            </div>
            <div>
              <div className="font-mono text-2xl font-bold text-surface-light">
                {completed}/{all.length}
              </div>
              <div className="text-xs uppercase tracking-wider text-surface-faint">Completed</div>
            </div>
          </div>
        </div>

        {tracks.map((track, ti) => {
          const modules = visibleModules(track.id);
          return (
            <section key={track.id} className="mt-10" data-testid={`training-track-${track.id}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1 pb-2">
                <h2 className="text-xl font-semibold text-surface-light">
                  {ti + 1}. {track.title}
                  {track.release === 'preview' && <span className="ml-2 align-middle text-xs font-normal uppercase tracking-wider text-status-yellow">Preview</span>}
                </h2>
                <span className="font-mono text-sm text-surface-faint">
                  {modules.length} {modules.length === 1 ? 'module' : 'modules'} · {formatDuration(trackSeconds(track.id))}
                </span>
              </div>
              <p className="mb-4 text-sm text-surface-faint">{track.summary}</p>
              <div className="grid grid-cols-1 border-l border-t border-surface-liner sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                {modules.map((m) => (
                  <ModuleCell key={m.id} module={m} progress={progress} />
                ))}
              </div>
            </section>
          );
        })}

        <div className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-surface-liner pt-4 text-xs text-surface-faint">
          <span>{previewModulesShown() && all.some((m) => m.release === 'preview') ? 'Preview modules cover features that are not released yet.' : ''}</span>
          {completed > 0 && <TextAction onClick={() => resetProgress()}>Reset my progress</TextAction>}
        </div>
      </div>
    </main>
  );
}
