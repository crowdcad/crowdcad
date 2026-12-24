'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { usePermissions } from '@/hooks/usePermissions';
import Link from 'next/link';
import { CrowdcadIcon } from '@/components/brand/brandlogo';
import LoginModal from '@/components/modals/auth/loginmodal';
import { useAuth } from '@/hooks/useauth';
import { ChevronRight } from '@/components/ui/icons';
import type { Event, Venue } from '@/app/types';
import { listCalendar, type CalendarEntry } from '@/lib/calendar';
import { loadVisible } from '@/lib/visibleRecords';
import { parseEventDate } from '@/lib/eventDate';
import { homeOverview } from '@/lib/homeOverview';
import { useCachedState } from '@/lib/pageCache';
import { firstOf } from '@/extensions';
import { WithPlus } from '@/components/settings/blocks';

function AuthQueryEffects({ onOpen, onSetError }: { onOpen: () => void; onSetError: (msg: string | null) => void }) {
  const searchParams = useSearchParams();

  useEffect(() => {
    if (searchParams.get('login') === 'true') {
      onOpen();
      if (searchParams.get('error') === 'auth') {
        onSetError('Please sign in to access this page');
      }
    }
  }, [searchParams, onOpen, onSetError]);

  return null;
}

const clock = (ms: number | null) => (ms === null ? '' : new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
const shortDate = (ms: number | null) => (ms === null ? '' : new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' }));

/** Signed in: the events running now and the last few that ended, beside a rail of shortcuts and what's coming up. */
function SignedInHome({ user }: { user: { uid: string; email?: string | null } }) {
  const router = useRouter();
  const [events, setEvents] = useCachedState<Event[] | null>(`home:events:${user.uid}`, null);
  const [calendar, setCalendar] = useCachedState<CalendarEntry[]>(`calendar:entries:${user.uid}`, []);
  // What this role sees (Settings > Roles): a responder gets the venues and what's coming up, not events.
  const { can, loading: permissionsLoading } = usePermissions();
  const canView = can('viewEvents');
  const canPast = canView && can('viewPastEvents');
  const canCreate = can('createEvents');
  useEffect(() => {
    if (permissionsLoading) return;
    let cancelled = false;
    void Promise.all([canView ? loadVisible<Event>('events', user) : Promise.resolve([]), listCalendar().catch(() => [])]).then(([visible, entries]) => {
      if (cancelled) return;
      setEvents(visible);
      setCalendar(entries);
    });
    return () => {
      cancelled = true;
    };
  }, [user, setEvents, setCalendar, canView, permissionsLoading]);
  const overview = useMemo(() => homeOverview(events ?? [], calendar), [events, calendar]);
  const loading = events === null;

  return (
    // The navbar's frame: 1600px with its side padding outside it, so the greeting lines up with the logo.
    <div className="px-4 md:px-8">
      <main className="mx-auto grid min-h-[calc(100dvh-3.5rem)] w-full max-w-[1600px] text-surface-light lg:grid-cols-[minmax(0,1fr)_22rem]" data-testid="home-signed-in">
        <div className="flex min-w-0 flex-col gap-10 py-8 lg:border-r lg:border-surface-liner lg:pr-10">
          <h1 className="sr-only">Home</h1>
          <HomeReadout />

          {!canView && !permissionsLoading && <HomeVenues user={user} />}

          {canView && <section aria-labelledby="home-live" className="flex flex-col gap-3">
            <h2 id="home-live" className="text-lg font-semibold">Running now</h2>
            {loading ? (
              <p className="text-surface-faint">Loading…</p>
            ) : overview.live.length === 0 ? (
              <p className="text-surface-faint">No events running.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[40rem] border-collapse text-sm tabular-nums" data-testid="home-live-events">
                  <thead>
                    <tr className="text-left text-xs text-surface-faint">
                      <th className="pb-2 font-medium">Event</th>
                      <th className="pb-2 font-medium">Venue</th>
                      <th className="pb-2 text-right font-medium">Teams</th>
                      <th className="pb-2 text-right font-medium">Open calls</th>
                      <th className="pb-2 text-right font-medium">Started</th>
                      <th className="relative pb-2">
                        <span className="sr-only">Open</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.live.map((e) => (
                      <tr key={e.id} className="border-t border-surface-liner last:border-b">
                        <td className="py-3 text-base font-semibold">
                          <span className="mr-2.5 inline-block h-2 w-2 rounded-circle bg-status-green align-middle" aria-hidden />
                          {e.name}
                        </td>
                        <td className="py-3 text-surface-light/80">{e.venue}</td>
                        <td className="py-3 text-right">{e.teams}</td>
                        <td className={`py-3 text-right ${e.openCalls ? 'font-semibold text-status-orange' : 'text-surface-light/80'}`}>{e.openCalls}</td>
                        <td className="py-3 text-right text-surface-light/80">{clock(e.startedAt)}</td>
                        <td className="py-3 pl-4 text-right">
                          <Link href={`/events/${e.id}/dispatch`} className="inline-flex h-8 items-center whitespace-nowrap border border-accent px-3 text-sm font-semibold uppercase tracking-wider text-accent transition-colors hover:bg-accent hover:text-accent-foreground">
                            Open dispatch
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>}

          {canPast && <section aria-labelledby="home-recent" className="flex flex-col gap-3">
            <h2 id="home-recent" className="text-lg font-semibold">Recent</h2>
            {!loading && overview.past.length === 0 ? (
              <p className="text-surface-faint">No ended events yet.</p>
            ) : (
              <ul className="text-sm tabular-nums">
                {overview.past.map((e) => (
                  <li key={e.id} className="grid grid-cols-[5rem_minmax(0,1fr)_auto_auto] items-center gap-4 border-t border-surface-liner py-3 last:border-b">
                    <span className="text-surface-faint">{shortDate(e.endedAt)}</span>
                    <span className="truncate font-medium">{e.name}</span>
                    <span className="text-surface-light/80">
                      {e.calls} {e.calls === 1 ? 'call' : 'calls'}
                    </span>
                    <Link href={`/events/${e.id}/summary`} className="font-medium text-accent hover:text-accent/80">
                      Summary
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>}
        </div>

        <aside aria-label="Shortcuts" className="flex flex-col gap-9 py-8 lg:pl-8">
          {canCreate && <button
            type="button"
            onClick={() => router.push('/venues/selection')}
            className="hidden h-10 items-center justify-center gap-2.5 border border-accent md:flex font-semibold uppercase tracking-wider text-accent transition-colors hover:bg-accent hover:text-accent-foreground"
            data-testid="home-set-up-event"
          >
            <WithPlus>Set up an event</WithPlus>
          </button>}
          <nav aria-label="Go to" className="flex flex-col">
            {[
              { href: canView ? '/venues/selection' : '/venues/overview', label: 'Venues' },
              { href: '/roster', label: 'Roster' },
              { href: '/calendar', label: 'Calendar' },
              { href: '/training', label: 'Training' },
            ].map((l) => (
              <Link key={l.href} href={l.href} className="flex items-center justify-between border-t border-surface-liner py-3.5 font-medium text-surface-light last:border-b hover:text-accent">
                {l.label}
                <ChevronRight className="h-4 w-4 text-surface-faint" aria-hidden />
              </Link>
            ))}
          </nav>
          <section aria-labelledby="home-next" className="flex flex-col gap-3.5">
            <h2 id="home-next" className="text-lg font-semibold">Coming up</h2>
            {!loading && overview.upcoming.length === 0 && <p className="text-sm text-surface-faint">Nothing scheduled.</p>}
            <ul className="flex flex-col gap-3.5">
              {overview.upcoming.map((u) => {
                const date = parseEventDate(u.day);
                return (
                  <li key={u.id} className="flex items-center gap-3.5">
                    <span className="flex h-12 w-12 shrink-0 flex-col items-center justify-center border border-surface-liner leading-tight" title={date?.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}>
                      <span className="text-lg font-semibold tabular-nums">{date?.getDate()}</span>
                      <span className="text-xs text-surface-faint">{date?.toLocaleDateString([], { weekday: 'short' })}</span>
                    </span>
                    <Link href={u.canOpen && canView ? `/events/${u.id}/scheduled` : `/calendar?day=${u.day}`} className="min-w-0 truncate font-medium text-surface-light hover:text-accent">
                      {u.name}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        </aside>
      </main>
    </div>
  );
}

/** The date and time. Fills in after mount, so the clock can't mismatch. Instance totals live in Settings > General. */
function HomeReadout() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4 border-b border-surface-liner pb-5" data-testid="home-readout">
      <div className="flex flex-wrap items-baseline gap-x-5 font-mono tabular-nums text-surface-light">
        <span className="text-4xl">{now ? now.toLocaleDateString([], { year: 'numeric', month: '2-digit', day: '2-digit' }) : '\u00a0'}</span>
        <span className="text-4xl text-surface-light/70">{now ? now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }) : ''}</span>
      </div>
    </div>
  );
}

/** A responder's home: the venues they can see, each opening its overview (map, leads, what's coming up). */
function HomeVenues({ user }: { user: { uid: string; email?: string | null } }) {
  const [venues, setVenues] = useCachedState<Venue[] | null>(`home:venues:${user.uid}`, null);
  useEffect(() => {
    let cancelled = false;
    void loadVisible<Venue>('venues', user).then((v) => {
      if (!cancelled) setVenues(v.sort((a, b) => a.name.localeCompare(b.name)));
    });
    return () => {
      cancelled = true;
    };
  }, [user, setVenues]);
  return (
    <section aria-labelledby="home-venues" className="flex flex-col gap-3" data-testid="home-venues">
      <h2 id="home-venues" className="text-lg font-semibold">Venues</h2>
      {venues === null ? (
        <p className="text-surface-faint">Loading…</p>
      ) : venues.length === 0 ? (
        <p className="text-surface-faint">No venues yet.</p>
      ) : (
        <ul className="text-sm">
          {venues.map((v) => (
            <li key={v.id} className="border-t border-surface-liner last:border-b">
              <Link href={`/venues/overview?venueId=${v.id}`} className="flex items-baseline justify-between gap-4 py-3 hover:text-accent">
                <span className="text-base font-semibold">{v.name}</span>
                <span className="truncate text-surface-faint">{v.address}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Signed out (no navbar): one panel to sign in, framed by the page's lines, with the site links at the bottom. */
function SignedOutHome({ onSignIn }: { onSignIn: () => void }) {
  const SignInAlternative = firstOf((x) => x.auth?.SignInAlternative);
  return (
    <main className="grid min-h-dvh w-full bg-surface-deepest text-surface-light md:grid-cols-[minmax(0,1fr)_30rem_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)_auto_minmax(0,1fr)]" data-testid="home-signed-out">
      <div className="hidden border-b border-surface-liner md:col-span-3 md:block" aria-hidden />
      <div className="hidden border-r border-surface-liner md:block" aria-hidden />
      <div className="flex flex-col items-center justify-center gap-9 bg-surface-deep px-6 py-14 sm:px-12">
        <CrowdcadIcon className="h-14 w-auto text-surface-light" />
        <h1 className="text-center text-3xl font-semibold">Sign in to CrowdCAD</h1>
        <button type="button" onClick={onSignIn} className="flex h-12 w-full items-center justify-center bg-accent font-semibold text-accent-foreground hover:bg-accent/90" data-testid="home-sign-in">
          Sign in
        </button>
        {SignInAlternative && (
          <div className="flex w-full flex-col gap-3 md:hidden">
            <SignInAlternative />
          </div>
        )}
      </div>
      <div className="hidden border-l border-surface-liner md:block" aria-hidden />
      {/* On a phone the page is only the way in: the links are for a computer. */}
      <footer className="hidden flex-wrap items-end justify-center gap-x-6 gap-y-2 border-t border-surface-liner p-6 text-sm text-surface-faint md:col-span-3 md:flex">
        <a href="https://crowdcad.org" target="_blank" rel="noopener noreferrer" className="hover:text-accent">
          crowdcad.org
        </a>
        <a href="https://github.com/crowdcad/crowdcad" target="_blank" rel="noopener noreferrer" className="hover:text-accent">
          crowdcad/crowdcad
        </a>
        <a href="https://www.gnu.org/licenses/agpl-3.0.en.html" target="_blank" rel="noopener noreferrer" className="hover:text-accent">
          AGPLv3 License
        </a>
        <Link href="/lite" className="hover:text-accent">
          CrowdCAD Lite
        </Link>
        <span>© {new Date().getFullYear()} CrowdCAD contributors</span>
      </footer>
    </main>
  );
}

export default function LandingPage() {
  const { user, ready } = useAuth();

  const [showLoginModal, setShowLoginModal] = useState(false);
  const [loginMode, setLoginMode] = useState<'login' | 'signup'>('login');
  const [initialError, setInitialError] = useState<string | null>(null);

  return (
    <>
      {user ? <SignedInHome user={user} /> : ready ? <SignedOutHome onSignIn={() => setShowLoginModal(true)} /> : <main className="min-h-dvh bg-surface-deepest" />}

      <Suspense fallback={null}>
        <AuthQueryEffects onOpen={() => setShowLoginModal(true)} onSetError={(msg) => setInitialError(msg)} />
      </Suspense>

      <LoginModal
        open={showLoginModal}
        mode={loginMode}
        onClose={() => {
          setShowLoginModal(false);
          setInitialError(null);
          if (window.location.search) {
            window.history.replaceState({}, '', window.location.pathname);
          }
        }}
        setMode={setLoginMode}
        initialError={initialError}
      />
    </>
  );
}
