'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Autocomplete, AutocompleteItem } from '@heroui/react';
import { staticSelectorButtonProps } from '@/lib/heroStatic';
import { AddRow, TextAction, WithPlus } from '@/components/settings/blocks';
import { ChevronLeft, ChevronRight, Plus } from '@/components/ui/icons';
import type { Event, Venue } from '@/app/types';
import { useAuth } from '@/hooks/useauth';
import Link from 'next/link';
import { useAdmin } from '@/hooks/useAdmin';
import { usePermissions } from '@/hooks/usePermissions';
import LoadingScreen from '@/components/ui/loading-screen';
import { useCachedState } from '@/lib/pageCache';
import FormModal from '@/components/ui/overlay/FormPanel';
import { MODAL_FIELD_CLASSNAMES } from '@/components/ui/fieldClassNames';
import { entriesToBackfill, listCalendar, monthWeeks, writeCalendarEntry, type CalendarEntry, type CalendarStatus } from '@/lib/calendar';
import { eventPath } from '@/lib/eventStatus';
import { parseEventDate, todayCalendarDay } from '@/lib/eventDate';
import { hhmmOf } from '@/lib/clock';
import { newEventCreatePath } from '@/lib/newEvent';
import { useIsMobile } from '@/hooks/use-mobile';
import { loadVisible } from '@/lib/visibleRecords';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// An entry keeps its fill and has a thick bar of its status color down its left edge.
const STATUS_STYLE: Record<CalendarStatus, string> = {
  scheduled: 'border-l-4 border-status-blue/60 bg-status-blue/15 text-surface-light',
  active: 'border-l-4 border-status-green/60 bg-status-green/15 text-surface-light',
  ended: 'border-l-4 border-surface-liner bg-surface-deep text-surface-faint',
};
const STATUS_LABEL: Record<CalendarStatus, string> = { scheduled: 'Scheduled', active: 'Active', ended: 'Ended' };

/**
 * The calendar (src/lib/calendar.ts): a month of events everyone signed in can see. Admins schedule an event on a
 * day (the usual event setup, ending in Schedule instead of launching), and opening it fills in the events they can
 * see in the venues tab. An event the viewer can open goes to it; anyone else sees its details.
 */
function CalendarPageInner() {
  const router = useRouter();
  // Scheduling opens event setup, which is for computers; phones only see and launch what's set up.
  const isPhone = useIsMobile();
  const searchParams = useSearchParams();
  const { user, ready } = useAuth();
  const { isAdmin, loading: adminLoading } = useAdmin();
  const maySchedule = isAdmin && !isPhone;
  // A role that can't open events (a responder) sees each entry's details instead.
  const { can, loading: permissionsLoading } = usePermissions();
  const canView = can('viewEvents');
  const focusDay = searchParams?.get('day') ?? '';
  const startAt = parseEventDate(focusDay) ?? new Date();
  const [month, setMonth] = useState({ year: startAt.getFullYear(), month: startAt.getMonth() });
  const uid = user?.uid ?? null;
  const [entries, setEntries] = useCachedState<CalendarEntry[] | null>(uid && `calendar:entries:${uid}`, null);
  const [events, setEvents] = useCachedState<Event[]>(uid && `calendar:events:${uid}`, []);
  const [venues, setVenues] = useCachedState<Venue[]>(uid && `calendar:venues:${uid}`, []);
  const [scheduling, setScheduling] = useState<{ day: string; venueId: string } | null>(null);
  const [details, setDetails] = useState<CalendarEntry | null>(null);
  const today = todayCalendarDay();
  // The day shown in the side panel on a wide screen.
  const [selectedDay, setSelectedDay] = useState(focusDay || today);

  useEffect(() => {
    if (ready && !user) {
      sessionStorage.setItem('redirectPath', '/calendar');
      router.push('/?login=true&error=auth');
    }
  }, [ready, user, router]);

  const load = useCallback(async () => {
    if (!user) return;
    const [listed, visible] = await Promise.all([listCalendar().catch(() => []), canView ? loadVisible<Event>('events', user) : Promise.resolve([] as Event[])]);
    setEvents(visible);
    setEntries(listed);
    if (!isAdmin) return;
    // Admins fill in what is missing (or out of date), so everyone else sees it too.
    const now = Date.now();
    const missing = entriesToBackfill(listed, visible, now);
    if (!missing.length) return;
    await Promise.all(missing.map((e) => writeCalendarEntry(e, now)));
    setEntries(await listCalendar().catch(() => listed));
  }, [user, isAdmin, canView, setEvents, setEntries]);

  useEffect(() => {
    if (!adminLoading && !permissionsLoading) void load();
  }, [adminLoading, permissionsLoading, load]);
  useEffect(() => {
    if (user && isAdmin) void loadVisible<Venue>('venues', user).then((v) => setVenues(v.sort((a, b) => (a.name || '').localeCompare(b.name || ''))));
  }, [user, isAdmin, setVenues]);

  // Entries by day; an event the viewer can see but has no entry yet (e.g. a non-admin's own) is shown from the event.
  const byDay = useMemo(() => {
    const now = Date.now();
    const all = new Map<string, CalendarEntry>((entries ?? []).map((e) => [e.id, e]));
    for (const e of entriesToBackfill(entries ?? [], events, now)) if (!all.has(e.id)) all.set(e.id, e);
    const out = new Map<string, CalendarEntry[]>();
    for (const e of all.values()) out.set(e.day, [...(out.get(e.day) ?? []), e]);
    for (const list of out.values()) list.sort((a, b) => (a.scheduleStart ?? 0) - (b.scheduleStart ?? 0) || a.name.localeCompare(b.name));
    return out;
  }, [entries, events]);
  const readable = useMemo(() => new Map(events.map((e) => [e.id, e])), [events]);

  if (!ready || !user || entries === null) return <LoadingScreen label="Loading calendar…" />;

  const weeks = monthWeeks(month.year, month.month);
  const monthKey = `${month.year}-${String(month.month + 1).padStart(2, '0')}`;
  const title = new Date(month.year, month.month, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const shift = (by: number) => setMonth((m) => {
    const d = new Date(m.year, m.month + by, 1);
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const open = (entry: CalendarEntry) => {
    const event = readable.get(entry.eventId);
    if (event) router.push(eventPath(event));
    else setDetails(entry);
  };
  const startScheduling = (day: string) => setScheduling({ day, venueId: venues.length === 1 ? venues[0]!.id : '' });

  return (
    <main className="min-h-[calc(100vh-3.5rem)] bg-surface-deepest px-4 pb-10 pt-8 text-surface-light md:px-8">
      <div className="mx-auto max-w-[1600px]">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <h1 className="text-3xl font-bold">Calendar</h1>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1">
              <button type="button" aria-label="Previous month" onClick={() => shift(-1)} className="p-1 text-surface-faint transition-colors hover:text-surface-light">
                <ChevronLeft className="h-5 w-5" />
              </button>
              <span className="min-w-[9rem] text-center text-lg font-semibold" data-testid="calendar-month">{title}</span>
              <button type="button" aria-label="Next month" onClick={() => shift(1)} className="p-1 text-surface-faint transition-colors hover:text-surface-light">
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
            <TextAction className="ml-2 !text-surface-faint hover:!text-surface-light" onClick={() => setMonth({ year: new Date().getFullYear(), month: new Date().getMonth() })}>
              Today
            </TextAction>
            {maySchedule && (
              <TextAction className="ml-3" onClick={() => startScheduling(focusDay >= today ? focusDay : today)} data-testid="calendar-schedule">
                <WithPlus>Schedule event</WithPlus>
              </TextAction>
            )}
          </div>
        </div>

        <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
        <div className="grid grid-cols-7 border-l border-t border-surface-liner" data-testid="calendar-grid">
          {WEEKDAYS.map((d) => (
            <div key={d} className="border-b border-r border-surface-liner bg-surface-deep px-2 py-1.5 text-xs font-semibold uppercase tracking-wider text-surface-faint">
              {d}
            </div>
          ))}
          {weeks.flat().map((day) => {
            const inMonth = day.startsWith(monthKey);
            const list = byDay.get(day) ?? [];
            return (
              <div
                key={day}
                className={`group relative min-h-[7.5rem] border-b border-r border-surface-liner p-1.5 ${inMonth ? '' : 'bg-surface-deep/40'} ${day === today ? 'ring-1 ring-inset ring-accent' : ''}`}
                data-testid={`calendar-day-${day}`}
              >
                <div className="mb-1 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setSelectedDay(day)}
                    aria-label={new Date(`${day}T00:00`).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' })}
                    aria-current={day === today ? 'date' : undefined}
                    aria-pressed={day === selectedDay}
                    className={`inline-flex h-6 min-w-6 items-center justify-center px-1 text-sm hover:ring-1 hover:ring-surface-faint ${day === today ? 'bg-accent font-semibold text-accent-foreground' : inMonth ? '' : 'text-surface-faint'}`}
                    data-testid={`calendar-pick-${day}`}
                  >
                    {Number(day.slice(8))}
                  </button>
                  {maySchedule && day >= today && (
                    <button
                      type="button"
                      className="text-surface-faint opacity-0 transition-opacity hover:text-surface-light focus-visible:opacity-100 group-hover:opacity-100"
                      aria-label={`Schedule an event on ${day}`}
                      title="Schedule an event on this day"
                      onClick={() => startScheduling(day)}
                      data-testid={`calendar-add-${day}`}
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <div className="flex flex-col gap-1">
                  {list.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => open(e)}
                      className={`w-full truncate px-1.5 py-0.5 text-left text-xs transition-colors hover:brightness-125 ${STATUS_STYLE[e.status]}`}
                      title={`${e.name}${e.venueName ? ` · ${e.venueName}` : ''} (${STATUS_LABEL[e.status]})`}
                      data-testid={`calendar-entry-${e.id}`}
                    >
                      {e.scheduleStart ? <span className="mr-1 font-mono">{hhmmOf(e.scheduleStart)}</span> : null}
                      {e.name}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-xs text-surface-faint">
          {(Object.keys(STATUS_LABEL) as CalendarStatus[]).map((s) => (
            <span key={s} className="inline-flex items-center gap-1.5">
              <span className={`inline-block h-3 w-3 ${STATUS_STYLE[s]}`} />
              {STATUS_LABEL[s]}
            </span>
          ))}
        </div>
        </div>
        <DayPanel
          day={selectedDay}
          today={today}
          byDay={byDay}
          readable={readable}
          onOpen={open}
          onSchedule={maySchedule && selectedDay >= today ? () => startScheduling(selectedDay) : undefined}
        />
        </div>
      </div>

      <FormModal
        isOpen={!!scheduling}
        onClose={() => setScheduling(null)}
        title="Schedule an event"
        formTestId="calendar-schedule-form"
        onSubmit={() => {
          if (!scheduling?.venueId) return;
          // The usual event setup, on this day; its last step schedules the event instead of launching it.
          router.push(newEventCreatePath(scheduling.venueId, { schedule: true, date: scheduling.day }));
        }}
      >
        {scheduling && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-surface-faint">
              On {parseEventDate(scheduling.day)?.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}. You&apos;ll set it up as usual; it waits on the calendar until it is launched.
            </p>
            {/* Type to find a venue: only the organization's venues, A to Z, no custom names. */}
            <Autocomplete
              clearButtonProps={{ 'aria-label': 'Clear' }}
              label="Venue"
              placeholder="Type a venue's name"
              isRequired
              defaultItems={venues}
              defaultFilter={(text, input) => text.toLowerCase().includes(input.trim().toLowerCase())}
              selectedKey={scheduling.venueId || null}
              onSelectionChange={(key) => setScheduling((s) => (s ? { ...s, venueId: key ? String(key) : '' } : s))}
              inputProps={{ classNames: MODAL_FIELD_CLASSNAMES }}
              selectorButtonProps={staticSelectorButtonProps}
              listboxProps={{ emptyContent: 'No venue by that name.' }}
              data-testid="calendar-schedule-venue"
            >
              {(v) => (
                <AutocompleteItem key={v.id} textValue={v.name || 'Untitled venue'}>
                  {v.name || 'Untitled venue'}
                </AutocompleteItem>
              )}
            </Autocomplete>
            {!venues.length && <p className="text-sm text-status-orange">Add a venue first (Venues).</p>}
          </div>
        )}
      </FormModal>

      <FormModal isOpen={!!details} onClose={() => setDetails(null)} title={details?.name ?? ''} onSubmit={() => setDetails(null)}>
        {details && (
          <dl className="grid grid-cols-[6rem_1fr] gap-y-2 text-sm">
            <dt className="text-surface-faint">Day</dt>
            <dd>{parseEventDate(details.day)?.toLocaleDateString() ?? details.day}</dd>
            {details.scheduleStart ? (
              <>
                <dt className="text-surface-faint">Time</dt>
                <dd className="font-mono">
                  {hhmmOf(details.scheduleStart)}
                  {details.scheduleEnd ? `–${hhmmOf(details.scheduleEnd)}` : ''}
                </dd>
              </>
            ) : null}
            {details.callTime ? (
              <>
                <dt className="text-surface-faint">Call time</dt>
                <dd className="font-mono">{details.callTime}</dd>
              </>
            ) : null}
            {details.venueName && (
              <>
                <dt className="text-surface-faint">Venue</dt>
                <dd>
                  {details.venueId ? (
                    <Link className="text-accent hover:underline" href={`/venues/overview?venueId=${details.venueId}`}>
                      {details.venueName}
                    </Link>
                  ) : (
                    details.venueName
                  )}
                </dd>
              </>
            )}
            <dt className="text-surface-faint">Status</dt>
            <dd>{STATUS_LABEL[details.status]}</dd>
          </dl>
        )}
      </FormModal>
    </main>
  );
}

/**
 * The side panel on a wide screen: the picked day's events (with teams and posts for those the viewer can
 * open), then the next two weeks.
 */
function DayPanel({
  day,
  today,
  byDay,
  readable,
  onOpen,
  onSchedule,
}: {
  day: string;
  today: string;
  byDay: Map<string, CalendarEntry[]>;
  readable: Map<string, Event>;
  onOpen: (entry: CalendarEntry) => void;
  onSchedule?: () => void;
}) {
  const list = byDay.get(day) ?? [];
  const soon = [...byDay.entries()]
    .filter(([d]) => d > today && d !== day)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, 14)
    .flatMap(([, entries]) => entries)
    .slice(0, 8);
  const label = parseEventDate(day)?.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) ?? day;
  const row = (e: CalendarEntry, withDay: boolean) => {
    const event = readable.get(e.eventId);
    return (
      <button key={e.id} type="button" onClick={() => onOpen(e)} className="flex w-full flex-col items-start gap-0.5 border-b border-surface-liner px-3.5 py-2 text-left hover:bg-surface-deep" data-testid={`calendar-panel-entry-${e.id}`}>
        <span className="flex w-full items-center justify-between gap-2 text-xs text-surface-faint">
          <span className="font-mono">
            {withDay ? `${parseEventDate(e.day)?.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) ?? e.day} ` : ''}
            {e.scheduleStart ? hhmmOf(e.scheduleStart) : ''}
            {e.scheduleEnd ? `–${hhmmOf(e.scheduleEnd)}` : ''}
          </span>
          {e.status !== 'scheduled' && <span className={`px-1.5 ${STATUS_STYLE[e.status]}`}>{STATUS_LABEL[e.status]}</span>}
        </span>
        <span className="w-full truncate font-semibold">{e.name}</span>
        <span className="w-full truncate text-xs text-surface-faint">
          {e.venueName}
          {event ? ` · ${event.staff?.length ?? 0} teams · ${event.eventPosts?.length ?? 0} posts` : ''}
        </span>
      </button>
    );
  };
  return (
    <aside className="sticky top-4 hidden w-80 shrink-0 flex-col gap-4 xl:flex" aria-label="Day details" data-testid="calendar-day-panel">
      <section className="border border-surface-liner bg-surface-deep/50">
        <div className="border-b border-surface-liner px-3.5 py-2.5">
          <h2 className="text-base font-bold">{label}</h2>
        </div>
        {list.length === 0 ? <p className="border-b border-surface-liner px-3.5 py-3 text-sm text-surface-faint">Nothing on this day.</p> : list.map((e) => row(e, false))}
        {onSchedule && (
          <AddRow className="border-b-0 px-3.5" onClick={onSchedule} data-testid="calendar-panel-schedule">
            Schedule on this day
          </AddRow>
        )}
      </section>
      <section className="border border-surface-liner bg-surface-deep/50">
        <div className="border-b border-surface-liner px-3.5 py-2.5">
          <h2 className="text-base font-bold">Coming up</h2>
        </div>
        {soon.length === 0 ? <p className="px-3.5 py-3 text-sm text-surface-faint">Nothing scheduled.</p> : soon.map((e) => row(e, true))}
      </section>
    </aside>
  );
}

// useSearchParams (the ?day= a scheduled event returns to) needs a Suspense boundary on a static page.
export default function CalendarPage() {
  return (
    <Suspense fallback={<LoadingScreen label="Loading calendar…" />}>
      <CalendarPageInner />
    </Suspense>
  );
}
