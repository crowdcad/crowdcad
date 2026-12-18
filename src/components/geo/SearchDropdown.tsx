'use client';

import { useEffect, type RefObject } from 'react';
import type { PlaceResult } from '@/lib/geo/geocode';

/**
 * What a place search found, as a dropdown over whatever is below the box: the places to pick from, or a
 * message ("No places found", "Search is unavailable…") in the same spot, so nothing below ever moves.
 * The caller positions it: put it in a `relative` wrapper around the search box.
 */
export default function SearchDropdown({
  results,
  message,
  onPick,
  onClose,
  rootRef,
  size = 'sm',
  testId,
  resultTestId = testId ? `${testId}-result` : undefined,
}: {
  results?: PlaceResult[] | null;
  message?: string | null;
  onPick: (result: PlaceResult) => void;
  /** Called on a click outside `rootRef` or Escape. */
  onClose: () => void;
  rootRef: RefObject<HTMLElement | null>;
  size?: 'xs' | 'sm';
  testId?: string;
  /** Each result's test id; `${testId}-result` unless given. */
  resultTestId?: string;
}) {
  const open = Boolean(message || (results && results.length));

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !rootRef.current?.contains(e.target as Node) && onClose();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, rootRef]);

  if (!open) return null;
  const text = size === 'xs' ? 'text-xs' : 'text-sm';
  return (
    <div className={`absolute left-0 right-0 top-full z-50 mt-1 border border-surface-liner bg-surface-deep shadow-lg ${text}`} data-testid={testId}>
      {message ? (
        <p className="px-3 py-2 text-surface-faint" role="status">
          {message}
        </p>
      ) : (
        <ul className="max-h-56 overflow-y-auto" aria-label="Places found">
          {results!.map((r, i) => (
            <li key={`${r.lat},${r.lon},${i}`}>
              <button type="button" className="w-full px-3 py-2 text-left hover:bg-surface-liner/30" onClick={() => onPick(r)} data-testid={resultTestId}>
                {r.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
