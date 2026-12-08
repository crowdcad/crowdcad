/**
 * What the signed-in home page lists: the events running now (with their teams and open calls), the last few that
 * ended, and the next few on the calendar. An event left running for more than a week (never ended) isn't listed as
 * running now.
 */
import type { Event } from '@/app/types';
import type { CalendarEntry } from '@/lib/calendar';
import { isOpenCall } from '@/lib/callMap';
import { parseEventDate, todayCalendarDay } from '@/lib/eventDate';
import { getEventEndTime, getScheduleBounds, isEventEnded, isEventScheduled } from '@/lib/eventStatus';

export interface LiveEventRow {
  id: string;
  name: string;
  venue: string;
  teams: number;
  openCalls: number;
  /** When it started (its schedule's From, else when it was made), or null. */
  startedAt: number | null;
}

export interface PastEventRow {
  id: string;
  name: string;
  endedAt: number | null;
  calls: number;
}

export interface UpcomingRow {
  id: string;
  name: string;
  /** "YYYY-MM-DD". */
  day: string;
  /** Whether this user can open the event itself (else it opens on the calendar). */
  canOpen: boolean;
}

const createdAtOf = (event: Event): number | null => {
  const t = typeof event.createdAt === 'number' ? event.createdAt : Date.parse(String(event.createdAt ?? ''));
  return Number.isFinite(t) ? t : null;
};

/** How long ago a running event may have started and still be listed as running now. */
export const LIVE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export function homeOverview(events: Event[], calendar: CalendarEntry[], now: number = Date.now(), limit = 3) {
  const live: LiveEventRow[] = [];
  const past: PastEventRow[] = [];
  for (const event of events) {
    if (isEventScheduled(event)) continue;
    if (isEventEnded(event, now)) {
      past.push({ id: event.id, name: event.name || 'Untitled event', endedAt: getEventEndTime(event) ?? createdAtOf(event), calls: (event.calls ?? []).length });
    } else {
      const startedAt = getScheduleBounds(event).start ?? createdAtOf(event);
      if (startedAt === null || now - startedAt > LIVE_WINDOW_MS) continue;
      live.push({
        id: event.id,
        name: event.name || 'Untitled event',
        venue: event.venue?.name ?? '',
        teams: (event.staff ?? []).length + (event.supervisor ?? []).length,
        openCalls: (event.calls ?? []).filter(isOpenCall).length,
        startedAt,
      });
    }
  }
  live.sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0));
  past.sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0));

  // Upcoming: scheduled entries from today on, plus scheduled events the user can see that have no entry yet.
  const today = todayCalendarDay(new Date(now));
  const visible = new Set(events.map((e) => e.id));
  const byId = new Map<string, UpcomingRow>();
  for (const entry of calendar) {
    if (entry.status === 'scheduled' && entry.day >= today) byId.set(entry.eventId, { id: entry.eventId, name: entry.name, day: entry.day, canOpen: visible.has(entry.eventId) });
  }
  for (const event of events) {
    const date = parseEventDate(event.date);
    const day = date ? todayCalendarDay(date) : '';
    if (isEventScheduled(event) && day >= today && !byId.has(event.id)) byId.set(event.id, { id: event.id, name: event.name || 'Untitled event', day, canOpen: true });
  }
  const upcoming = [...byId.values()].sort((a, b) => a.day.localeCompare(b.day) || a.name.localeCompare(b.name));

  return { live, past: past.slice(0, limit), upcoming: upcoming.slice(0, limit) };
}

/** "Good morning" / "Good afternoon" / "Good evening" for the hour. */
export function greetingFor(at: Date = new Date()): string {
  const h = at.getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}
