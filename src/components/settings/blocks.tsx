'use client';

import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Tooltip } from '@heroui/react';
import { CircleHelp, Pencil, Trash2 } from '@/components/ui/icons';

/**
 * The building blocks of Settings and Profile: a block is a heading on a thin line with its actions at the
 * line's right end, then its rows straight below. No cards: those are for things that float (modals, panels).
 */
export function SettingsBlock({
  title,
  action,
  description,
  children,
  testId,
}: {
  title: ReactNode;
  /** Text actions (TextAction) at the right end of the heading line. */
  action?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  testId?: string;
}) {
  return (
    <section className="w-full" data-testid={testId}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1 border-b border-surface-liner pb-2">
        <h3 className="text-xl font-semibold text-surface-light">{title}</h3>
        {action && <div className="flex flex-wrap items-center gap-x-5 gap-y-1">{action}</div>}
      </div>
      {description && <p className="mt-2 text-sm text-surface-faint">{description}</p>}
      {children}
    </section>
  );
}

/** A "?" after a label that shows a short explanation on hover, focus or tap. */
export function HelpTip({ content, label }: { content: ReactNode; label: string }) {
  return (
    <Tooltip content={<span className="block max-w-xs">{content}</span>} placement="top">
      <span tabIndex={0} role="img" aria-label={`About ${label}`} className="inline-flex cursor-help text-surface-faint outline-none hover:text-surface-light focus-visible:ring-2 focus-visible:ring-accent">
        <CircleHelp className="h-3.5 w-3.5" />
      </span>
    </Tooltip>
  );
}

/** One setting: its label and hint (or a "?" tip) on the left, its control on the right, a thin line under it. */
export function SettingRow({ label, hint, tip, children, testId }: { label: ReactNode; hint?: ReactNode; tip?: ReactNode; children?: ReactNode; testId?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-surface-liner/60 py-3" data-testid={testId}>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 font-medium text-surface-light">
          {label}
          {tip && <HelpTip content={tip} label={typeof label === 'string' ? label : 'this setting'} />}
        </div>
        {hint && <div className="text-sm text-surface-faint">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

/**
 * The "+" on add actions: two full-length strokes in a square exactly as tall as a capital letter (1cap),
 * sitting on the baseline, so it lines up with the uppercase label beside it.
 */
export function PlusGlyph({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 10 10" width="0.7em" height="0.7em" style={{ width: '1cap', height: '1cap' }} className={`shrink-0 ${className}`}>
      <path d="M5 0v10M0 5h10" stroke="currentColor" strokeWidth={1.7} />
    </svg>
  );
}

/** A label with the plus in front, baseline-aligned. Drop it into any button. */
export function WithPlus({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-baseline gap-[0.5em]">
      <PlusGlyph />
      <span>{children}</span>
    </span>
  );
}

const TEXT_ACTION = 'text-sm font-semibold uppercase tracking-wider underline-offset-4 hover:underline disabled:opacity-50 disabled:no-underline';

/** An action as text: on a block's heading line, or at the end of a row. */
export function TextAction({ danger, className = '', type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { danger?: boolean }) {
  return <button type={type} className={`${TEXT_ACTION} ${danger ? 'text-status-red' : 'text-accent'} ${className}`} {...rest} />;
}

const ICON_ACTION =
  'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors disabled:pointer-events-none disabled:opacity-50';

type IconActionProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & { 'aria-label': string };

/** Edit at the end of a row: a pencil, as in Settings. Needs an aria-label naming what it edits. */
export function EditAction({ className = '', type = 'button', title, ...rest }: IconActionProps) {
  return (
    <button type={type} title={title ?? rest['aria-label']} className={`${ICON_ACTION} text-surface-light/70 hover:bg-surface-deep hover:text-surface-light ${className}`} {...rest}>
      <Pencil className="h-4 w-4" />
    </button>
  );
}

/** Delete at the end of a row: a red bin, as in Settings. Needs an aria-label naming what it deletes. */
export function DeleteAction({ className = '', type = 'button', title, ...rest }: IconActionProps) {
  return (
    <button type={type} title={title ?? rest['aria-label']} className={`${ICON_ACTION} text-status-red hover:bg-status-red/10 ${className}`} {...rest}>
      <Trash2 className="h-4 w-4" />
    </button>
  );
}

/** The last row of a list, which adds to it. `sticky` pins it to the bottom of a scrolling list. */
export function AddRow({ children, sticky, className = '', type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { sticky?: boolean }) {
  return (
    <button
      type={type}
      className={`flex w-full items-center gap-2 border-b border-surface-liner/60 py-2.5 text-left text-sm font-semibold uppercase tracking-wider text-surface-faint transition-colors hover:bg-surface-deep hover:text-accent disabled:opacity-50 ${sticky ? 'sticky bottom-0 z-[2] border-t bg-surface-deepest' : ''} ${className}`}
      {...rest}
    >
      <WithPlus>{children}</WithPlus>
    </button>
  );
}

/** A choice of a few options in one bordered strip (Off / Admins / Everyone). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  disabled,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex border border-surface-liner">
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            className={`px-3.5 py-1.5 text-sm font-semibold uppercase tracking-wider transition-colors disabled:opacity-50 ${i ? 'border-l border-surface-liner' : ''} ${
              on ? 'bg-accent/15 text-accent' : 'text-surface-faint hover:text-surface-light'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
