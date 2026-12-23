import type { Event, TeamLogEntry } from '@/app/types';
import { parseEventDate } from '@/lib/eventDate';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const toTimestamp = (value: string | number | undefined | null): number | null => {
  // 0 is PocketBase's unset number, not 1970.
  if (value === undefined || value === null || value === '' || value === 0) return null;
  const ts = typeof value === 'number' ? value : Date.parse(value);
  return Number.isNaN(ts) ? null : ts;
};

/**
 * The event's schedule window (setup's From/To). Events made before
 * scheduleUtils read the date as a calendar day saved it a day off (a day
 * early west of UTC), which ended them as soon as their real day began: the
 * From time always falls on the event's own day, so a window that doesn't is
 * moved onto it.
 */
export function getScheduleBounds(event: Partial<Pick<Event, 'date' | 'scheduleStart' | 'scheduleEnd'>>): { start: number | null; end: number | null } {
  const start = toTimestamp(event.scheduleStart);
  const end = toTimestamp(event.scheduleEnd);
  const day = parseEventDate(event.date);
  if (start === null || !day) return { start, end };
  const s = new Date(start);
  const shiftDays = Math.round((day.getTime() - new Date(s.getFullYear(), s.getMonth(), s.getDate()).getTime()) / DAY_MS);
  if (Math.abs(shiftDays) !== 1) return { start, end };
  // By calendar day, not 24 hours, so a daylight-saving change keeps the wall times.
  const shift = (t: number) => {
    const d = new Date(t);
    d.setDate(d.getDate() + shiftDays);
    return d.getTime();
  };
  return { start: shift(start), end: end === null ? null : shift(end) };
}

/**
 * The event's own designated end (event setup's End Time), mirroring the
 * field-resolution order `analyticsUtils.getScheduleWindow` uses for the
 * summary page's reporting window.
 */
export function getEventEndTime(
  event: Pick<Event, 'postingEnd' | 'scheduleEnd' | 'endTime' | 'end'> & Partial<Pick<Event, 'date' | 'scheduleStart'>>
): number | null {
  const endFields: (string | number | undefined | null)[] = [
    event.postingEnd,
    getScheduleBounds(event).end,
    event.endTime,
    event.end,
  ];
  for (const value of endFields) {
    const ts = toTimestamp(value);
    if (ts !== null) return ts;
  }
  return null;
}

/**
 * Most recent timestamp across every dispatch log entry recorded for the
 * event (call, team, and supervisor logs, Log notes, equipment moves) — the
 * "any dispatch information logs" signal used to auto-end an event nobody
 * remembered to end manually.
 */
export function getLastActivityTimestamp(
  event: Pick<Event, 'calls' | 'staff' | 'supervisor' | 'createdAt'> & Partial<Pick<Event, 'eventLog' | 'eventEquipment'>>
): number | null {
  let latest: number | null = null;
  const consider = (ts: number | undefined) => {
    if (typeof ts === 'number' && (latest === null || ts > latest)) latest = ts;
  };

  (event.calls || []).forEach((call) => (call.log || []).forEach((entry) => consider(entry.timestamp)));
  (event.staff || []).forEach((staff) => (staff.log || []).forEach((entry) => consider(entry.timestamp)));
  (event.supervisor || []).forEach((sup) => (sup.log || []).forEach((entry) => consider(entry.timestamp)));
  (event.eventLog || []).forEach((entry) => consider(entry.timestamp));
  (event.eventEquipment || []).forEach((eq) => (eq.custodyLog || []).forEach((entry) => consider(entry.t)));

  if (latest === null) {
    const created = toTimestamp(event.createdAt);
    if (created !== null) latest = created;
  }

  return latest;
}

/**
 * The true end of the reporting window for an event, no matter how old or
 * forgotten it is: whichever comes later of the event's own designated end
 * time and one hour past the last dispatch log entry recorded for it — the
 * same backstop `isEventEnded` uses, so charts/stats never cut off activity
 * that ran past a stale scheduled end, and never stay unbounded for an
 * event nobody remembered to end. An explicitly-ended event uses the moment
 * it was actually ended instead, a deliberate stop rather than an inferred one.
 */
export function getEffectiveEndTime(event: Event): number | null {
  if (event.ended && typeof event.endedAt === 'number') {
    return event.endedAt;
  }

  const designatedEnd = getEventEndTime(event);
  const lastActivity = getLastActivityTimestamp(event);
  const activityBackstop = lastActivity !== null ? lastActivity + HOUR_MS : null;

  if (designatedEnd === null) return activityBackstop;
  if (activityBackstop === null) return designatedEnd;
  return Math.max(designatedEnd, activityBackstop);
}

/**
 * Whether data collection should be considered stopped for this event:
 * either a dispatcher explicitly ended it, or its designated end time has
 * passed and an hour has gone by with no dispatch activity logged since —
 * a backup for events nobody remembers to end manually.
 */
export function isEventEnded(event: Event, now: number = Date.now()): boolean {
  if (event.ended) return true;
  // A scheduled event hasn't started, whatever its day: it waits to be launched.
  if (isEventScheduled(event)) return false;

  const endTime = getEventEndTime(event);
  if (endTime === null || now < endTime) return false;

  const lastActivity = getLastActivityTimestamp(event) ?? endTime;
  return now - lastActivity >= HOUR_MS;
}

/**
 * Ended by the backstop alone (past its end time and an hour with nothing logged), not by a dispatcher: such an
 * event can be resumed, since one Log entry is new activity and reopens it for another hour.
 */
export function isEventAutoEnded(event: Event, now: number = Date.now()): boolean {
  return !event.ended && isEventEnded(event, now);
}

/** The Log note that resumes an auto-ended event ("HHMM - Event resumed"). */
export function resumeLogEntry(now: number = Date.now()): TeamLogEntry {
  const d = new Date(now);
  const hhmm = `${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
  return { timestamp: now, message: `${hhmm} - Event resumed` };
}

/** Set up ahead of its day and not launched yet (src/lib/calendar.ts). */
export function isEventScheduled(event: Pick<Event, 'status'>): boolean {
  return event.status === 'scheduled';
}

/** Where opening an event goes: a scheduled one to its Launch page, an ended one to its summary, else dispatch. */
export function eventPath(event: Event, now: number = Date.now()): string {
  if (isEventScheduled(event)) return `/events/${event.id}/scheduled`;
  return isEventEnded(event, now) ? `/events/${event.id}/summary` : `/events/${event.id}/dispatch`;
}
