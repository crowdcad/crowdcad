'use client';
/** Shown by public/sw.js when a page can't be reached and isn't saved: the boards that are, on this computer. */
import { useEffect, useState } from 'react';
import { ChevronRight } from '@/components/ui/icons';
import { useAuth } from '@/hooks/useauth';
import { listSavedEvents, type SavedEventInfo } from '@/lib/offline/savedEvents';

export default function OfflinePage() {
  const { user } = useAuth();
  const [events, setEvents] = useState<SavedEventInfo[] | null>(null);

  useEffect(() => {
    if (!user) return setEvents(null);
    listSavedEvents(user.uid).then(setEvents, () => setEvents([]));
  }, [user]);

  return (
    <main className="mx-auto max-w-xl px-6 py-16 text-surface-light" data-testid="offline-page">
      <h1 className="text-2xl font-semibold">No connection</h1>
      <p className="mt-2 text-surface-light/70">This page needs the internet. Boards opened on this computer in the last week still work.</p>
      {!!events?.length && (
        <ul className="mt-6 border-t border-surface-liner/60">
          {events.map((e) => (
            <li key={e.id}>
              {/* A plain link: moving inside the app would ask the server first. */}
              <a href={`/events/${e.id}/dispatch`} className="flex items-center justify-between gap-4 border-b border-surface-liner/60 py-3 hover:text-accent">
                <span className="font-medium">{e.name || 'Event'}</span>
                <span className="flex items-center gap-2 text-sm text-surface-faint">
                  Saved {new Date(e.savedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}
                  <ChevronRight className="h-4 w-4" />
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={() => window.location.reload()} className="mt-6 inline-flex h-10 items-center bg-accent px-4 font-semibold text-surface-deepest hover:bg-accent/90">
        Try again
      </button>
    </main>
  );
}
