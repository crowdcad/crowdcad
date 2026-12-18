'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { Venue } from '@/app/types';
import { useAuth } from '@/hooks/useauth';
import { usePermissions } from '@/hooks/usePermissions';
import LoadingScreen from '@/components/ui/loading-screen';
import VenuePreviewMap from '@/components/venues/venuepreviewmap';
import { loadVisible } from '@/lib/visibleRecords';
import { listCalendar, upcomingAt, type CalendarEntry } from '@/lib/calendar';
import { parseEventDate } from '@/lib/eventDate';
import { useCachedState } from '@/lib/pageCache';
import { ChevronLeft, MapPin } from '@/components/ui/icons';

const hhmm = (t: number | undefined) => (t ? new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }) : '');

/**
 * A venue's overview: its map, address, description, leads to contact and what's coming up there. Everyone
 * who can see the venue gets this; it's all a responder sees of venues. Without ?venueId= it lists the venues.
 */
function VenueOverview() {
  const router = useRouter();
  const params = useSearchParams();
  const venueId = params.get('venueId');
  const { user, ready } = useAuth();
  const { can } = usePermissions();
  const uid = user?.uid ?? null;
  const [venues, setVenues] = useCachedState<Venue[] | null>(uid && `venues:overview:${uid}`, null);
  const [calendar, setCalendar] = useCachedState<CalendarEntry[]>(uid && `calendar:entries:${uid}`, []);
  const [picked, setPicked] = useState<Parameters<typeof VenuePreviewMap>[0]['picked']>(null);

  useEffect(() => {
    if (ready && !user) {
      sessionStorage.setItem('redirectPath', `/venues/overview${venueId ? `?venueId=${venueId}` : ''}`);
      router.push('/?login=true&error=auth');
    }
  }, [ready, user, router, venueId]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void Promise.all([loadVisible<Venue>('venues', user), listCalendar().catch(() => [])]).then(([v, c]) => {
      if (cancelled) return;
      setVenues(v.sort((a, b) => a.name.localeCompare(b.name)));
      setCalendar(c);
    });
    return () => {
      cancelled = true;
    };
  }, [user, setVenues, setCalendar]);

  const venue = venues?.find((v) => v.id === venueId) ?? null;
  const upcoming = useMemo(() => (venue ? upcomingAt(venue.id, calendar) : []), [venue, calendar]);

  if (!ready || !user) return <LoadingScreen label="Loading…" />;

  return (
    <div className="px-4 md:px-8">
      <main className="mx-auto w-full max-w-[1600px] py-8 text-surface-light" data-testid="venue-overview">
        {!venueId ? (
          <>
            <h1 className="mb-6 text-3xl font-bold">Venues</h1>
            {venues === null ? (
              <p className="text-surface-faint">Loading…</p>
            ) : venues.length === 0 ? (
              <p className="text-surface-faint">No venues yet.</p>
            ) : (
              <ul className="max-w-3xl" data-testid="venue-overview-list">
                {venues.map((v) => (
                  <li key={v.id} className="border-t border-surface-liner last:border-b">
                    <Link href={`/venues/overview?venueId=${v.id}`} className="flex items-baseline justify-between gap-4 py-3.5 hover:text-accent">
                      <span className="font-semibold">{v.name}</span>
                      <span className="truncate text-sm text-surface-faint">{v.address}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : venues === null ? (
          <p className="text-surface-faint">Loading…</p>
        ) : !venue ? (
          <p className="text-surface-faint">This venue isn&apos;t available.</p>
        ) : (
          <>
            <Link href={can('viewEvents') ? '/venues/selection' : '/venues/overview'} className="mb-4 inline-flex items-center gap-1 text-sm text-surface-faint hover:text-accent">
              <ChevronLeft className="h-4 w-4" aria-hidden /> Venues
            </Link>
            <h1 className="text-3xl font-bold">{venue.name}</h1>
            {venue.address && (
              <p className="mt-1 flex items-center gap-1.5 text-surface-light/80">
                <MapPin className="h-4 w-4 shrink-0 text-surface-faint" aria-hidden />
                <a className="hover:text-accent" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(venue.address)}`} target="_blank" rel="noreferrer">
                  {venue.address}
                </a>
              </p>
            )}
            <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
              <div className="flex min-w-0 flex-col gap-6">
                <div className="h-72 border border-surface-liner sm:h-[28rem]">
                  <VenuePreviewMap venue={venue} picked={picked} onPick={setPicked} />
                </div>
                {venue.description && <p className="whitespace-pre-wrap text-surface-light/90">{venue.description}</p>}
              </div>
              <aside className="flex flex-col gap-8">
                <section aria-labelledby="venue-contacts" className="flex flex-col gap-3">
                  <h2 id="venue-contacts" className="text-lg font-semibold">Contacts</h2>
                  {!venue.leads?.length && !venue.contactInfo && <p className="text-sm text-surface-faint">No contacts set up.</p>}
                  <ul className="text-sm">
                    {venue.leads?.map((l, i) => (
                      <li key={i} className="border-t border-surface-liner py-3 last:border-b" data-testid="venue-overview-lead">
                        <div className="font-semibold">{l.name}</div>
                        <div className="text-xs text-surface-faint">Venue lead</div>
                        <div className="mt-1 flex flex-wrap gap-x-4">
                          {l.phone && <a className="text-accent" href={`tel:${l.phone}`}>{l.phone}</a>}
                          {l.email && <a className="break-all text-accent" href={`mailto:${l.email}`}>{l.email}</a>}
                        </div>
                      </li>
                    ))}
                  </ul>
                  {venue.contactInfo && <p className="text-sm text-surface-light/80">{venue.contactInfo}</p>}
                </section>
                <section aria-labelledby="venue-upcoming" className="flex flex-col gap-3">
                  <h2 id="venue-upcoming" className="text-lg font-semibold">Coming up</h2>
                  {upcoming.length === 0 ? (
                    <p className="text-sm text-surface-faint">Nothing scheduled here.</p>
                  ) : (
                    <ul className="text-sm tabular-nums" data-testid="venue-overview-upcoming">
                      {upcoming.map((e) => {
                        const date = parseEventDate(e.day);
                        return (
                          <li key={e.id} className="border-t border-surface-liner py-3 last:border-b">
                            <div className="font-semibold">{e.name}</div>
                            <div className="text-surface-light/80">{date?.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}</div>
                            <div className="mt-0.5 flex flex-wrap gap-x-4 text-surface-faint">
                              {e.callTime && <span>Call {e.callTime}</span>}
                              {e.scheduleStart && <span>Start {hhmm(e.scheduleStart)}</span>}
                              {e.scheduleEnd && <span>End {hhmm(e.scheduleEnd)}</span>}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              </aside>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

export default function VenueOverviewPage() {
  return (
    <Suspense fallback={<LoadingScreen label="Loading…" />}>
      <VenueOverview />
    </Suspense>
  );
}
