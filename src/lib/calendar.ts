/**
 * The calendar (the navbar's Calendar page): one small entry per event, so everyone signed in can see what is on
 * without reading the events themselves (they hold calls and patient details). Only admins write entries: when they
 * set up, schedule or launch an event, and by backfilling the events they can see in the venues tab when they open
 * the calendar. An entry's id is its event's.
 */
import type { Event } from '@/app/types';
import { assert } from '@/lib/assert';
import { isPracticeEvent } from '@/extensions';
import { dbService } from '@/lib/services';
import { eventCalendarDay, todayCalendarDay } from '@/lib/eventDate';
import { getScheduleBounds, isEventEnded, isEventScheduled } from '@/lib/eventStatus';

export const CALENDAR_COLLECTION = 'calendar';

export type CalendarStatus = 'scheduled' | 'active' | 'ended';

export interface CalendarEntry {
  /** The event's id (also the entry's). */
  id: string;
  eventId: string;
  name: string;
  /** "YYYY-MM-DD". */
  day: string;
  venueId?: string;
  venueName?: string;
  status: CalendarStatus;
  scheduleStart?: number;
  scheduleEnd?: number;
  /** When staff should arrive, "HH:MM". */
  callTime?: string;
  updatedAt?: number;
}

export function calendarStatusOf(event: Event, now: number = Date.now()): CalendarStatus {
  if (isEventScheduled(event)) return 'scheduled';
  return isEventEnded(event, now) ? 'ended' : 'active';
}

/** An event's entry, or null when it has no day or is for practice. */
export function calendarEntryOf(event: Event, now: number = Date.now()): CalendarEntry | null {
  const day = eventCalendarDay(event.date);
  if (!day || !event.id || isPracticeEvent(event)) return null;
  const { start, end } = getScheduleBounds(event);
  return {
    id: event.id,
    eventId: event.id,
    name: event.name || 'Untitled event',
    day,
    ...(event.venue?.id ? { venueId: event.venue.id } : {}),
    ...(event.venue?.name ? { venueName: event.venue.name } : {}),
    status: calendarStatusOf(event, now),
    ...(start !== null ? { scheduleStart: start } : {}),
    ...(end !== null ? { scheduleEnd: end } : {}),
    ...(event.callTime ? { callTime: event.callTime } : {}),
  };
}

const SAME_FIELDS = ['name', 'day', 'venueId', 'venueName', 'status', 'scheduleStart', 'scheduleEnd', 'callTime'] as const;

/** The entries to write so the calendar matches these events: missing ones, and ones whose details have changed. */
export function entriesToBackfill(entries: CalendarEntry[], events: Event[], now: number = Date.now()): CalendarEntry[] {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const out: CalendarEntry[] = [];
  for (const event of events) {
    if (event.status === 'draft') continue;
    const want = calendarEntryOf(event, now);
    if (!want) continue;
    const have = byId.get(want.id);
    if (!have || SAME_FIELDS.some((k) => have[k] !== want[k])) out.push(want);
  }
  return out;
}

export async function listCalendar(): Promise<CalendarEntry[]> {
  const docs = await dbService.getCollection<Omit<CalendarEntry, 'id'>>(CALENDAR_COLLECTION);
  return docs.filter((d) => d.exists && d.data).map((d) => ({ ...(d.data as Omit<CalendarEntry, 'id'>), id: d.id }));
}

/** Writes an entry (admins only); quiet on failure, since the event itself is already saved. */
export async function writeCalendarEntry(entry: CalendarEntry, now: number = Date.now()): Promise<void> {
  const { id, ...data } = entry;
  assert(() => id !== '', 'a calendar entry needs an id');
  try {
    await dbService.setDocument(CALENDAR_COLLECTION, id, { ...data, updatedAt: now });
  } catch (err) {
    console.error('Calendar: could not save entry', err);
  }
}

/** Writes an event's entry (admins only). */
export async function saveCalendarEntry(event: Event, now: number = Date.now()): Promise<void> {
  const entry = calendarEntryOf(event, now);
  if (entry) await writeCalendarEntry(entry, now);
}

export async function removeCalendarEntry(eventId: string): Promise<void> {
  try {
    await dbService.deleteDocument(CALENDAR_COLLECTION, eventId);
  } catch {
    // no entry, or not an admin
  }
}

/** A month's days, Sunday first, as weeks of "YYYY-MM-DD" (days of the months either side fill the first and last weeks). */
export function monthWeeks(year: number, month: number): string[][] {
  const pad = (n: number) => String(n).padStart(2, '0');
  const dayOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const first = new Date(year, month, 1);
  const last = new Date(year, month + 1, 0);
  const weeks: string[][] = [];
  let d = new Date(year, month, 1 - first.getDay());
  while (d <= last || weeks[weeks.length - 1]!.length < 7) {
    if (!weeks.length || weeks[weeks.length - 1]!.length === 7) weeks.push([]);
    weeks[weeks.length - 1]!.push(dayOf(d));
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  }
  return weeks;
}

/** Coming up at a venue: entries from today on that haven't ended, soonest first. */
export function upcomingAt(venueId: string, entries: CalendarEntry[], today = todayCalendarDay()): CalendarEntry[] {
  return entries
    .filter((e) => e.venueId === venueId && e.day >= today && e.status !== 'ended')
    .sort((a, b) => a.day.localeCompare(b.day) || (a.scheduleStart ?? 0) - (b.scheduleStart ?? 0));
}
