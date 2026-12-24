'use client';

import { useEffect, useState } from 'react';
import { Check } from '@/components/ui/icons';
import type { WizardStep, WizardStepStatus } from './types';

type Props = {
  steps: WizardStep[];
  currentStepId: string;
  onStepChange: (stepId: string) => void;
  className?: string;
  /** Steps finished before this visit (editing something saved): they show their tick from the start. */
  done?: string[];
};

function getStatus(step: WizardStep, currentStepId: string): WizardStepStatus {
  if (step.id === currentStepId) return 'current';
  if (step.isComplete) return 'completed';
  return 'upcoming';
}

const STATUS_ANNOUNCEMENT: Record<WizardStepStatus, string> = {
  completed: 'completed',
  current: 'current step',
  upcoming: 'upcoming',
};

/** A step's mark: done once looked at with nothing left to do, a red asterisk while something's required, a dash until seen. */
function StepMark({ step, seen, current }: { step: WizardStep; seen: boolean; current: boolean }) {
  if (step.needsAction) return <span className="hidden shrink-0 font-mono text-sm leading-none text-status-red sm:inline" aria-hidden>*</span>;
  if (current) return null;
  if (seen && step.isComplete) return <Check className="hidden h-3.5 w-3.5 shrink-0 text-status-green sm:block" aria-hidden />;
  return <span className="hidden h-px w-2.5 shrink-0 bg-surface-faint/70 sm:block" aria-hidden />;
}

/** On phones the number carries the mark instead: red while something's required, green once done. */
function numberColor(step: WizardStep, seen: boolean, current: boolean): string {
  const wide = current ? 'sm:text-accent' : 'sm:text-surface-faint';
  if (step.needsAction) return `text-status-red ${wide}`;
  if (current) return 'text-accent';
  if (seen && step.isComplete) return `text-status-green ${wide}`;
  return 'text-surface-faint';
}

/**
 * One full-width bar of steps. Each step is as wide as its number and name; the step you're on takes the
 * rest of the width and gets the blue line underneath, growing and shrinking smoothly as you move. A step
 * gets its tick only once it's been looked at and has nothing left to do; until then a dash, or a red
 * asterisk while something on it is required. When editing, `done` ticks what an earlier visit finished. On a phone the other steps show only their number, with no
 * lines between them, and the number's colour stands in for the marks.
 */
export default function StepProgress({ steps, currentStepId, onStepChange, className, done }: Props) {
  const [visited, setSeen] = useState<Set<string>>(() => new Set([currentStepId]));
  const seen = new Set([...visited, ...(done ?? [])]);
  useEffect(() => setSeen((s) => (s.has(currentStepId) ? s : new Set(s).add(currentStepId))), [currentStepId]);
  return (
    <ol aria-label="Progress" className={`flex h-11 w-full border-y border-surface-liner ${className ?? ''}`}>
      {steps.map((step, i) => {
        const status = getStatus(step, currentStepId);
        const current = status === 'current';
        const clickable = status !== 'upcoming';
        return (
          <li
            key={step.id}
            className={`flex min-w-0 border-surface-liner sm:border-r transition-[flex-grow] duration-300 ease-out sm:last:border-r-0 motion-reduce:transition-none ${current ? 'flex-[1_0_auto]' : 'flex-[0_1_auto]'}`}
          >
            <button
              type="button"
              disabled={!clickable}
              aria-current={current ? 'step' : undefined}
              onClick={() => clickable && onStepChange(step.id)}
              className={`relative flex h-full w-full min-w-0 items-center gap-1.5 px-2.5 text-left sm:gap-2 sm:px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent disabled:cursor-default ${
                current
                  ? 'text-surface-light'
                  : status === 'completed'
                    ? 'text-surface-light/85 hover:text-surface-light'
                    : 'text-surface-faint'
              }`}
            >
              {/* The name and where it stands, for screen readers; what follows is the same thing drawn. */}
              <span className="sr-only">
                {`${step.label}: ${step.needsAction ? 'needs your input' : status === 'completed' && !seen.has(step.id) ? 'not looked at yet' : STATUS_ANNOUNCEMENT[status]}`}
              </span>
              <span aria-hidden className={`font-mono text-xs ${numberColor(step, seen.has(step.id), current)}`}>{i + 1}</span>
              <span aria-hidden className={current ? 'whitespace-nowrap' : 'hidden truncate sm:inline'}>{step.label}</span>
              <StepMark step={step} seen={seen.has(step.id)} current={current} />
              <span
                aria-hidden
                className={`absolute inset-x-0 -bottom-px h-0.5 bg-accent transition-opacity duration-300 ${current ? 'opacity-100' : 'opacity-0'}`}
              />
            </button>
          </li>
        );
      })}
    </ol>
  );
}
