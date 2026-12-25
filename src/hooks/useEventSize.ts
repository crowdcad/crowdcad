'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Event } from '@/app/types';
import { isPocketbaseBackend } from '@/lib/services';
import { eventSize, type EventSize } from '@/lib/eventSize';

/**
 * How full the open event is (src/lib/eventSize.ts), for those it is shown to (`enabled`), or null. Hand `measure` each
 * copy the server sends: it counts at most once a second, and changes its answer by whole percents.
 */
export function useEventSize(enabled: boolean): { size: EventSize | null; measure: (stored: Event) => void } {
  const [size, setSize] = useState<EventSize | null>(null);
  const latest = useRef<Event | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const on = useRef(enabled);
  on.current = enabled;

  const count = useCallback(() => {
    if (timer.current || !on.current || !latest.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      if (!latest.current) return;
      const next = eventSize(latest.current, isPocketbaseBackend);
      setSize((prev) => (prev && Math.floor(prev.share * 100) === Math.floor(next.share * 100) ? prev : next));
    }, 1000);
  }, []);
  const measure = useCallback((stored: Event) => {
    latest.current = stored;
    count();
  }, [count]);

  useEffect(() => {
    count();
    return () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
  }, [enabled, count]);

  return { size: enabled ? size : null, measure };
}
