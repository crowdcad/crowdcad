import React from 'react';
import { X } from '@/components/ui/icons';

/**
 * The end of a team chip on a call: a thin line, then a bare icon the height of the chip's text, faint until hovered.
 * (HeroUI's own is a filled disc, which read as another status dot.)
 */
export const CHIP_CLOSE_CLASS =
  'ml-1.5 flex h-5 items-center self-center border-l border-surface-light/20 pl-1.5 text-surface-light opacity-60 transition-opacity hover:opacity-100 active:opacity-100';

export const ChipRemoveIcon = () => <X className="h-4 w-4" strokeWidth={2} />;
