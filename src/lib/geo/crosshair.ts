/** Placing a point without a mouse: arrow keys move a crosshair, Enter or Space puts the point there. */

/** Which way an arrow key goes on screen, or null for any other key. */
export function arrowDirection(key: string): { dx: number; dy: number } | null {
  switch (key) {
    case 'ArrowLeft':
      return { dx: -1, dy: 0 };
    case 'ArrowRight':
      return { dx: 1, dy: 0 };
    case 'ArrowUp':
      return { dx: 0, dy: -1 };
    case 'ArrowDown':
      return { dx: 0, dy: 1 };
    default:
      return null;
  }
}

export const isPlaceKey = (key: string) => key === 'Enter' || key === ' ';
/** F completes the area being drawn, from wherever the crosshair is. */
export const isFinishKey = (key: string) => key.toLowerCase() === 'f';

/** The first point's open circle, once it can complete the area (AreaVertex). */
export const finishTarget = (root: ParentNode | null | undefined): HTMLElement | null => root?.querySelector<HTMLElement>('[data-finish-area]') ?? null;

/** Whether the crosshair, at this spot on the page, is on the open circle: placing there completes the area too. */
export function isOnTarget(target: HTMLElement | null, x: number, y: number, slack = 4): boolean {
  if (!target) return false;
  const r = target.getBoundingClientRect();
  return x >= r.left - slack && x <= r.right + slack && y >= r.top - slack && y <= r.bottom + slack;
}

/** A crosshair step on an image, in percent of its size. */
export const STEP_PCT = 2;
export const FINE_STEP_PCT = 0.2;

const clampPct = (n: number) => Math.min(100, Math.max(0, Number(n.toFixed(2))));

/** The crosshair after an arrow key (Shift for small steps), kept on the image. */
export function stepOnImage(at: { x: number; y: number }, dir: { dx: number; dy: number }, fine: boolean): { x: number; y: number } {
  const step = fine ? FINE_STEP_PCT : STEP_PCT;
  return { x: clampPct(at.x + dir.dx * step), y: clampPct(at.y + dir.dy * step) };
}

/** How far to pan so `point` sits at least `margin` inside `view` (0 when it already does). */
export function panIntoView(point: { x: number; y: number }, view: { left: number; top: number; right: number; bottom: number }, margin = 32): { dx: number; dy: number } {
  const shift = (p: number, lo: number, hi: number) => {
    if (hi - lo <= margin * 2) return (lo + hi) / 2 - p;
    if (p < lo + margin) return lo + margin - p;
    if (p > hi - margin) return hi - margin - p;
    return 0;
  };
  return { dx: shift(point.x, view.left, view.right), dy: shift(point.y, view.top, view.bottom) };
}
