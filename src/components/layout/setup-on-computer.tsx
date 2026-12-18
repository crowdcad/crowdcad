'use client';

import Link from 'next/link';

/**
 * What a phone sees instead of venue or event setup: those steps need a big screen. On a phone an event that
 * was set up ahead (scheduled) is launched from the calendar or its venue, and venues have their overview.
 */
export default function SetupOnComputer({ kind }: { kind: 'event' | 'venue' }) {
  return (
    <main className="flex min-h-[calc(100dvh-3.5rem)] items-center bg-surface-deepest px-6 text-surface-light" data-testid="setup-on-computer">
      <div className="mx-auto w-full max-w-md">
        <h1 className="border-b border-surface-liner pb-2 text-2xl font-semibold">{kind === 'event' ? 'Set up events on a computer' : 'Set up venues on a computer'}</h1>
        <p className="mt-3 text-surface-faint">
          {kind === 'event'
            ? "Event setup needs a bigger screen. On a phone you can launch an event that's already set up: open it from the calendar or its venue."
            : "Venue setup needs a bigger screen. On a phone you can see each venue's overview."}
        </p>
        <div className="mt-5 flex gap-6 text-sm font-semibold uppercase tracking-wider">
          <Link href="/calendar" className="text-accent underline-offset-4 hover:underline">
            Calendar
          </Link>
          <Link href="/venues/selection" className="text-accent underline-offset-4 hover:underline">
            Venues
          </Link>
        </div>
      </div>
    </main>
  );
}
