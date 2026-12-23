'use client';

import React from 'react';
import { ChevronLeft, ChevronRight } from '@/components/ui/icons';

/** The previous or next map layer: the chevron itself is the button, with no box around it. */
export default function LayerStepButton({ to, onPress, isDisabled }: { to: 'previous' | 'next'; onPress: () => void; isDisabled?: boolean }) {
  const Chevron = to === 'previous' ? ChevronLeft : ChevronRight;
  const label = to === 'previous' ? 'Previous layer' : 'Next layer';
  return (
    <button
      type="button"
      onClick={onPress}
      disabled={isDisabled}
      aria-label={label}
      title={label}
      className="flex shrink-0 items-center justify-center p-0.5 text-surface-light transition-colors hover:text-accent disabled:cursor-default disabled:text-surface-faint disabled:opacity-40"
    >
      <Chevron className="h-7 w-7" />
    </button>
  );
}
