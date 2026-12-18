'use client';

import React from 'react';
import { ChevronLeft, ChevronRight } from '@/components/ui/icons';

type Props = {
  children: React.ReactNode;
  onPress: () => void;
  /** back: chevron on the left. next: chevron on the right, in the accent colour. plain: just the word. */
  kind?: 'back' | 'next' | 'plain';
  isDisabled?: boolean;
  testId?: string;
};

/** Setup's Back / Continue / Skip / Cancel: the word and a chevron, no box, underlined on hover. */
export default function NavButton({ children, onPress, kind = 'plain', isDisabled, testId }: Props) {
  return (
    <button
      type="button"
      onClick={onPress}
      disabled={isDisabled}
      data-testid={testId}
      className={`group inline-flex h-9 items-center gap-1.5 px-1 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-40 ${
        kind === 'next' ? 'text-accent' : 'text-surface-light/85 hover:text-surface-light'
      }`}
    >
      {kind === 'back' && <ChevronLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5 group-disabled:translate-x-0" aria-hidden />}
      <span className="underline-offset-4 decoration-1 group-hover:underline group-disabled:no-underline">{children}</span>
      {kind === 'next' && <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-disabled:translate-x-0" aria-hidden />}
    </button>
  );
}
