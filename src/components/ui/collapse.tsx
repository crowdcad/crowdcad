'use client';

import React, { useEffect, useState } from 'react';
import { ChevronDown } from '@/components/ui/icons';

/** As long as .dispatch-expand-grid's transition (globals.css), and a little. */
const CLOSE_MS = 320;

/**
 * What a "show more" control opens inside a panel: it slides open and closed at the team cards' pace, at once with
 * reduced motion, and is off the page while closed. In a column with a gap, pull it up by the gap (`className="-mt-2"`)
 * and pad the content instead (`innerClassName="pt-2"`), so nothing jumps as it comes and goes.
 */
export function Collapse({ open, className = '', innerClassName = '', children }: { open: boolean; className?: string; innerClassName?: string; children: React.ReactNode }) {
  const [present, setPresent] = useState(open);
  const [wide, setWide] = useState(open);
  if (open && !present) setPresent(true);
  useEffect(() => {
    if (open) {
      // Drawn closed first, so there is something to open from.
      let second = 0;
      const first = requestAnimationFrame(() => (second = requestAnimationFrame(() => setWide(true))));
      return () => {
        cancelAnimationFrame(first);
        cancelAnimationFrame(second);
      };
    }
    setWide(false);
    const id = setTimeout(() => setPresent(false), CLOSE_MS);
    return () => clearTimeout(id);
  }, [open]);
  if (!present) return null;
  return (
    <div className={`dispatch-expand-grid ${wide ? 'dispatch-expand-grid--open' : ''} ${className}`} aria-hidden={!open} inert={!open}>
      <div className="dispatch-expand-inner min-w-0">
        <div className={`dispatch-expand-fade ${wide ? 'dispatch-expand-fade--open' : ''} ${innerClassName}`}>{children}</div>
      </div>
    </div>
  );
}

/** The chevron of a control that opens a Collapse. */
export function CollapseChevron({ open, className = 'size-3.5' }: { open: boolean; className?: string }) {
  return <ChevronDown className={`shrink-0 transition-transform duration-300 ${open ? 'rotate-180' : ''} ${className}`} aria-hidden />;
}

/** A line that opens to more below it. */
export function Disclosure({ label, labelClassName = '', className = '', children }: { label: React.ReactNode; labelClassName?: string; className?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={className}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={`inline-flex items-center gap-1.5 text-left hover:text-surface-light ${labelClassName}`}>
        {label}
        <CollapseChevron open={open} />
      </button>
      <Collapse open={open}>{children}</Collapse>
    </div>
  );
}
