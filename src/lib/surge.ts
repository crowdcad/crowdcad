import type { Event } from '@/app/types';

/**
 * Turning the event's surge on and off. Every activation, automatic or by hand, goes through here, so each one is a
 * period in `surgeLog` for the after-event logs and the summary's availability graph.
 */
export function surgeStarted(event: Pick<Event, 'surgeLog'>, startedAt: number): Partial<Event> {
  return { manualSurgeActive: true, manualSurgeStartedAt: startedAt, surgeLog: [...(event.surgeLog || []), { startedAt }] };
}

/** Closes the open period, if any. */
export function surgeEnded(event: Pick<Event, 'surgeLog'>, endedAt: number): Partial<Event> {
  const log = event.surgeLog || [];
  const last = log.length - 1;
  return {
    manualSurgeActive: false,
    manualSurgeStartedAt: undefined,
    surgeLog: last >= 0 && log[last].endedAt === undefined ? log.map((period, i) => (i === last ? { ...period, endedAt } : period)) : log,
  };
}
