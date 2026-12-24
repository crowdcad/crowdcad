import React from 'react';
import { Move } from '@/components/ui/icons';

/** Moves a location on the map (or puts one there) without dragging: press it, then click the new spot or use the crosshair. */
export default function PlaceOnMapButton({ name, onMap, isActive, onPress }: { name: string; onMap: boolean; isActive: boolean; onPress: () => void }) {
  const label = onMap ? `Move ${name} on the map` : `Place ${name} on the map`;
  return (
    <button
      type="button"
      onClick={onPress}
      aria-label={label}
      aria-pressed={isActive}
      title={onMap ? 'Move on the map' : 'Place on the map'}
      data-place-on-map={name}
      className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full ${isActive ? 'bg-accent text-accent-foreground' : 'text-surface-light hover:bg-surface-liner'}`}
    >
      <Move className="h-3.5 w-3.5" />
    </button>
  );
}

/** Focus goes back to the button that started the move. */
export const focusPlaceOnMap = (name: string) =>
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-place-on-map="${CSS.escape(name)}"]`)?.focus());
