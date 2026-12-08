'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { CrowdcadIcon } from '@/components/brand/brandlogo';
import LoginModal from '@/components/modals/auth/loginmodal';
import { useAuth } from '@/hooks/useauth';
import { ChevronRight, Plus } from '@/components/ui/icons';
import type { Event } from '@/app/types';
import { listCalendar, type CalendarEntry } from '@/lib/calendar';
import { loadVisible } from '@/lib/visibleRecords';
import { parseEventDate } from '@/lib/eventDate';
import { greetingFor, homeOverview } from '@/lib/homeOverview';
import { useCachedState } from '@/lib/pageCache';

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
  useEffect(() => {
    let cancelled = false;
    void Promise.all([loadVisible<Event>('events', user), listCalendar().catch(() => [])]).then(([visible, entries]) => {
      if (cancelled) return;
      setEvents(visible);
      setCalendar(entries);
    });
    return () => {
      cancelled = true;
    };
  }, [user, setEvents, setCalendar]);
  const overview = useMemo(() => homeOverview(events ?? [], calendar), [events, calendar]);
  const loading = events === null;

  return (
    <main className="grid min-h-[calc(100dvh-3.5rem)] w-full bg-surface-deepest text-surface-light lg:grid-cols-[minmax(0,1fr)_22rem]" data-testid="home-signed-in">
      <div className="flex min-w-0 flex-col gap-10 px-4 py-8 sm:px-10 lg:border-r lg:border-surface-liner">
        <h1 className="text-3xl font-semibold">{greetingFor()}</h1>

        <section aria-labelledby="home-live" className="flex flex-col gap-3">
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
                    <th className="pb-2">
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
                      <td className={`py-3 text-right ${e.openCalls ? 'font-semibold text-status-yellow' : 'text-surface-light/80'}`}>{e.openCalls}</td>
                      <td className="py-3 text-right text-surface-light/80">{clock(e.startedAt)}</td>
                      <td className="py-3 pl-4 text-right">
                        <Link href={`/events/${e.id}/dispatch`} className="inline-flex h-9 items-center whitespace-nowrap bg-accent px-4 text-sm font-semibold text-surface-deepest hover:bg-accent/90">
                          Open dispatch
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section aria-labelledby="home-recent" className="flex flex-col gap-3">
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
        </section>
      </div>

      <aside aria-label="Shortcuts" className="flex flex-col gap-9 bg-surface-deep px-4 py-8 sm:px-8">
        <button
          type="button"
          onClick={() => router.push('/venues/selection')}
          className="flex h-12 items-center justify-center gap-2 bg-accent font-semibold text-surface-deepest hover:bg-accent/90"
          data-testid="home-set-up-event"
        >
          <Plus className="h-4 w-4" aria-hidden />
          Set up an event
        </button>
        <nav aria-label="Go to" className="flex flex-col">
          {[
            { href: '/venues/selection', label: 'Venue maps' },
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
                  <Link href={u.canOpen ? `/events/${u.id}/scheduled` : `/calendar?day=${u.day}`} className="min-w-0 truncate font-medium text-surface-light hover:text-accent">
                    {u.name}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      </aside>
    </main>
  );
}

/** Signed out (no navbar): one panel to sign in, framed by the page's lines, with the site links at the bottom. */
function SignedOutHome({ onSignIn }: { onSignIn: () => void }) {
  return (
    <main className="grid min-h-dvh w-full bg-surface-deepest text-surface-light md:grid-cols-[minmax(0,1fr)_30rem_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)_auto_minmax(0,1fr)]" data-testid="home-signed-out">
      <div className="hidden border-b border-surface-liner md:col-span-3 md:block" aria-hidden />
      <div className="hidden border-r border-surface-liner md:block" aria-hidden />
      <div className="flex flex-col items-center justify-center gap-9 bg-surface-deep px-6 py-14 sm:px-12">
        <CrowdcadIcon className="h-14 w-auto text-surface-light" />
        <h1 className="text-center text-3xl font-semibold">Sign in to CrowdCAD</h1>
        <button type="button" onClick={onSignIn} className="flex h-12 w-full items-center justify-center bg-accent font-semibold text-surface-deepest hover:bg-accent/90" data-testid="home-sign-in">
          Sign in
        </button>
      </div>
      <div className="hidden border-l border-surface-liner md:block" aria-hidden />
      <footer className="flex flex-wrap items-end justify-center gap-x-6 gap-y-2 border-t border-surface-liner p-6 text-sm text-surface-faint md:col-span-3">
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
