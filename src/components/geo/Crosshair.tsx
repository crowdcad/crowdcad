'use client';

import React, { useEffect, useRef, useState } from 'react';
import { arrowDirection, finishTarget, isFinishKey, isOnTarget, isPlaceKey, panIntoView, stepOnImage } from '@/lib/geo/crosshair';

export const CROSSHAIR_HINT = 'Arrow keys move, Shift for small steps, Enter places';
export const FINISH_HINT = 'Press F to finish the area, or Enter on its first point';

/** The mark itself, centered on its parent's origin: white under black, so it shows on any map. */
export function CrosshairMark({ hint, finish }: { hint?: boolean; finish?: boolean }) {
  return (
    <span className="pointer-events-none absolute left-0 top-0" aria-hidden>
      <svg width="40" height="40" viewBox="0 0 40 40" className="absolute -left-5 -top-5 max-w-none">
        {[
          { stroke: 'white', strokeWidth: 5 },
          { stroke: 'black', strokeWidth: 2 },
        ].map((line) => (
          <g key={line.stroke} {...line} fill="none">
            <path d="M20 1V15M20 25V39M1 20H15M25 20H39" />
            <circle cx="20" cy="20" r="1" />
          </g>
        ))}
      </svg>
      {(hint || finish) && (
        <span className="absolute left-0 top-7 w-max max-w-[240px] -translate-x-1/2 rounded bg-surface-deepest px-2 py-1 text-center text-xs text-surface-light shadow">
          {finish ? FINISH_HINT : CROSSHAIR_HINT}
        </span>
      )}
    </span>
  );
}

/**
 * Places points on an image map from the keyboard. Put it inside the element that wraps the image: it covers the
 * image, lets the mouse through, and shows its crosshair while it has keyboard focus. Turning `active` on, or
 * changing `task` while it's on, moves focus to it (not on first render), so a button that starts placing leads here.
 */
export function ImageCrosshair({
  active,
  task = '',
  onPlace,
  onPan,
  scale = 1,
  label = 'Map',
}: {
  active: boolean;
  /** What is being placed ("marker", "move:3"): a new one takes focus again. */
  task?: string;
  /** A point in percent of the image, like a click there. */
  onPlace: (p: { x: number; y: number }) => void;
  /** Moves a zoomed map by this many screen pixels to keep the crosshair in view. Without it the page scrolls. */
  onPan?: (dx: number, dy: number) => void;
  /** The map's zoom: the crosshair stays one size on screen. */
  scale?: number;
  label?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const markRef = useRef<HTMLDivElement | null>(null);
  const [at, setAt] = useState({ x: 50, y: 50 });
  const [shown, setShown] = useState(false);
  const [placed, setPlaced] = useState(false);
  const [said, setSaid] = useState('');
  const [canFinish, setCanFinish] = useState(false);
  const surface = () => ref.current?.closest('[data-map-viewport]') ?? ref.current?.parentElement;
  // The open circle is drawn beside this, so look after every render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setCanFinish(!!finishTarget(surface())));

  const doing = active ? `on:${task}` : null;
  const wasDoing = useRef(doing);
  useEffect(() => {
    if (doing && doing !== wasDoing.current) ref.current?.focus({ preventScroll: true });
    wasDoing.current = doing;
    if (!doing) setShown(false);
  }, [doing]);

  useEffect(() => {
    const mark = markRef.current;
    if (!shown || !mark) return;
    const view = mark.closest('[data-map-viewport]');
    if (!onPan || !view) {
      // Not returned: newer browsers give back a promise, which React would call as this effect's cleanup.
      void mark.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      return;
    }
    // The map may still be gliding from the last step (a CSS transition): measure where it ends up.
    for (const glide of view.getAnimations({ subtree: true })) {
      if (glide instanceof CSSTransition && glide.effect instanceof KeyframeEffect && glide.effect.target?.contains(mark)) glide.finish();
    }
    const m = mark.getBoundingClientRect();
    const { dx, dy } = panIntoView({ x: m.left, y: m.top }, view.getBoundingClientRect());
    if (dx || dy) onPan(dx, dy);
    // Only as the crosshair moves: panning with the mouse must not be pulled back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, shown]);

  if (!active) return null;
  const words = (p: { x: number; y: number }) => `${Math.round(p.x)}% across, ${Math.round(p.y)}% down`;
  return (
    <div
      ref={ref}
      role="application"
      tabIndex={0}
      aria-label={`${label}. ${canFinish ? `${FINISH_HINT}. ` : ''}${CROSSHAIR_HINT}.`}
      data-testid="image-crosshair"
      className="pointer-events-none absolute inset-0 z-40 outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
      onFocus={(e) => setShown(e.currentTarget.matches(':focus-visible'))}
      onBlur={() => setShown(false)}
      onKeyDown={(e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const dir = arrowDirection(e.key);
        if (dir) {
          e.preventDefault();
          setShown(true);
          const next = stepOnImage(at, dir, e.shiftKey);
          setAt(next);
          setSaid(words(next));
        } else if (isPlaceKey(e.key)) {
          e.preventDefault();
          if (e.repeat) return;
          setPlaced(true);
          setSaid(`Placed at ${words(at)}`);
          const target = finishTarget(surface());
          const mark = markRef.current?.getBoundingClientRect();
          if (mark && isOnTarget(target, mark.left, mark.top)) {
            setSaid('Area finished');
            target!.click();
          } else onPlace(at);
        } else if (isFinishKey(e.key)) {
          const target = finishTarget(surface());
          if (!target) return;
          e.preventDefault();
          setSaid('Area finished');
          target.click();
        }
      }}
    >
      {shown && (
        <div ref={markRef} className="absolute" style={{ left: `${at.x}%`, top: `${at.y}%`, transform: `scale(${1 / scale})`, transformOrigin: '0 0' }}>
          <CrosshairMark hint={!placed} finish={canFinish} />
        </div>
      )}
      <span className="sr-only" role="status">
        {said}
      </span>
    </div>
  );
}
