'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * The page's scrollbar on computers, drawn over the content as on phones. The native one is hidden (globals.css),
 * so a page that starts or stops scrolling never shifts the page or the navbar sideways. A thin thumb at the right
 * edge shows while scrolling or with the pointer near it, and can be dragged. Inner scroll areas keep their own.
 */
const MIN_THUMB = 32;
const HIDE_AFTER_MS = 900;

export default function PageScrollbar() {
  const [fine, setFine] = useState(false);
  const [thumb, setThumb] = useState<{ top: number; height: number } | null>(null);
  const [shown, setShown] = useState(false);
  const [dragging, setDragging] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const drag = useRef<{ startY: number; startScroll: number } | null>(null);

  useEffect(() => {
    const mq = window.matchMedia('(pointer: fine)');
    const read = () => setFine(mq.matches);
    read();
    mq.addEventListener('change', read);
    return () => mq.removeEventListener('change', read);
  }, []);

  useEffect(() => {
    if (!fine) return;
    const root = document.documentElement;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const view = window.innerHeight;
      const total = root.scrollHeight;
      if (total <= view + 1) return setThumb(null);
      const height = Math.max(MIN_THUMB, (view / total) * view);
      const top = (window.scrollY / (total - view)) * (view - height);
      setThumb({ top, height });
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const flash = () => {
      schedule();
      setShown(true);
      clearTimeout(hideTimer.current);
      hideTimer.current = setTimeout(() => setShown(false), HIDE_AFTER_MS);
    };
    const nearEdge = (e: PointerEvent) => {
      if (e.clientX >= window.innerWidth - 16) flash();
    };
    measure();
    const ro = new ResizeObserver(schedule);
    ro.observe(document.body);
    window.addEventListener('scroll', flash, { passive: true });
    window.addEventListener('resize', schedule);
    window.addEventListener('pointermove', nearEdge, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(hideTimer.current);
      ro.disconnect();
      window.removeEventListener('scroll', flash);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('pointermove', nearEdge);
    };
  }, [fine]);

  if (!fine || !thumb) return null;

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { startY: e.clientY, startScroll: window.scrollY };
    setDragging(true);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const root = document.documentElement;
    const view = window.innerHeight;
    const perPx = (root.scrollHeight - view) / (view - thumb.height);
    window.scrollTo({ top: drag.current.startScroll + (e.clientY - drag.current.startY) * perPx });
  };
  const endDrag = () => {
    drag.current = null;
    setDragging(false);
  };

  return (
    <div
      aria-hidden
      className={`page-scrollbar fixed right-0.5 z-[70] w-1.5 rounded-full bg-zinc-500/50 transition-opacity duration-300 hover:w-2 hover:bg-zinc-500/70 print:hidden ${
        shown || dragging ? 'opacity-100' : 'pointer-events-none opacity-0'
      }`}
      style={{ top: thumb.top, height: thumb.height }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    />
  );
}
