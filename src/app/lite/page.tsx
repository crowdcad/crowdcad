'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Input } from '@heroui/react';
import { Check, X } from '@/components/ui/icons';
import LiteStoredEvents, { LiteStorageNotice } from '@/components/lite/litestoredevents';

/**
 * Lite Landing Page (/lite)
 *
 * This page is the entry point for Lite mode.
 * - No login required
 * - No Firebase auth or firestore calls
 * - User can enter a local event name to start Lite setup
 * - Entirely local-only
 *
 * GUARDRAIL: This file intentionally does NOT import firebase.ts, useAuth(), or any cloud hooks.
 * If you need to add data persistence, use IndexedDB or localStorage.
 */

export default function LiteLandingPage() {
  const router = useRouter();
  const [eventName, setEventName] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  const inputClassNames = {
    inputWrapper:
      'rounded-large px-4 bg-surface-lighter/30 border border-surface-light/30 hover:bg-surface-lighter/30 shadow-none group-data-[focus=true]:bg-surface-lighter/30 group-data-[focus-visible=true]:bg-surface-lighter/30 group-data-[focus-visible=true]:ring-0 group-data-[focus-visible=true]:ring-offset-0 focus-within:ring-0',
    input:
      'text-surface-light outline-none focus:outline-none data-[focus=true]:outline-none focus:ring-0 focus-visible:ring-0',
  } as const;

  const handleStartLiteMode = () => {
    if (!eventName.trim()) {
      alert('Please enter an event name');
      return;
    }

    // Generate a simple local event ID (could be UUID in prod, but for now use timestamp-based)
    const localEventId = `local_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    // Store event name in sessionStorage for retrieval on create page
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(`lite_event_${localEventId}`, JSON.stringify({ name: eventName }));
    }

    setIsCreating(true);
    // Navigate to Lite create page
    router.push(`/lite/create?eventId=${localEventId}`);
  };

  return (
    <main className="h-[calc(100dvh-3.5rem)] w-full overflow-y-auto bg-surface-deepest text-surface-light lg:overflow-hidden">
      {/* the navbar's frame: 1600px with its side padding outside it, a divider before the side list */}
      <div className="min-h-full px-4 md:px-8 lg:h-full">
        <div className="mx-auto flex min-h-full max-w-[1600px] flex-col lg:h-full lg:flex-row">
          {/* start an event, then the ones already in this browser (their own scrolling box, so nothing moves) */}
          <div className="flex min-w-0 flex-1 flex-col gap-8 py-8 lg:min-h-0 lg:border-r lg:border-surface-liner lg:py-14 lg:pr-12">
            <div className="flex max-w-3xl flex-col gap-3">
              <h1 className="text-5xl font-bold leading-none md:text-6xl">CrowdCAD Lite</h1>
              <p className="text-lg text-surface-light/80">
                Run an event&apos;s dispatch board in this browser. No account and no server: set up your teams, locations and
                equipment, then dispatch. It keeps working if the network drops.
              </p>
            </div>

            <form
              className="flex max-w-3xl flex-col gap-3 sm:flex-row sm:items-end"
              onSubmit={(e) => { e.preventDefault(); handleStartLiteMode(); }}
            >
              <div className="flex flex-1 flex-col gap-2">
                <label htmlFor="event-name" className="text-sm font-semibold">Event name</label>
                <Input
                  id="event-name"
                  // The label above isn't tied to HeroUI's inner input, so name it here too.
                  aria-label="Event Name"
                  placeholder="e.g., Big Game"
                  value={eventName}
                  onChange={(e) => setEventName(e.target.value)}
                  classNames={inputClassNames}
                  size="lg"
                  disabled={isCreating}
                />
              </div>
              <Button
                type="submit"
                isLoading={isCreating}
                size="lg"
                // color="primary" resolves to this dark theme's near-black grey (see #49); use the accent blue.
                className="flex items-center justify-center gap-2 bg-accent px-7 font-bold uppercase tracking-wider text-accent-foreground"
              >
                Start event
              </Button>
            </form>

            <LiteStoredEvents className="max-h-[28rem] lg:max-h-none lg:flex-1" />
          </div>

          {/* what Lite has and what needs a server */}
          <aside className="flex flex-none flex-col gap-7 border-t border-surface-liner py-8 lg:w-[25rem] lg:overflow-y-auto lg:border-t-0 lg:py-14 lg:pl-8">
            <section className="flex flex-col gap-3">
              <h2 className="text-2xl font-bold">In Lite</h2>
              <ul className="flex flex-col gap-3">
                {IN_LITE.map((item) => (
                  <li key={item} className="flex gap-3"><Check className="mt-0.5 h-4 w-4 flex-none text-status-green" aria-hidden="true" /><span>{item}</span></li>
                ))}
              </ul>
            </section>
            <section className="flex flex-col gap-3 border-t border-surface-liner pt-6">
              <h2 className="text-2xl font-bold">Needs your own server</h2>
              <ul className="flex flex-col gap-3 text-surface-light/80">
                {NEEDS_SERVER.map((item) => (
                  <li key={item} className="flex gap-3"><X className="mt-0.5 h-4 w-4 flex-none text-surface-faint" aria-hidden="true" /><span>{item}</span></li>
                ))}
              </ul>
              <a href="https://www.crowdcad.org/docs/self-hosting" className="text-accent hover:text-accent/80">Set up your own server →</a>
            </section>
            <LiteStorageNotice className="mt-auto border-t border-surface-liner pt-5" />
          </aside>
        </div>
      </div>
    </main>
  );
}

const IN_LITE = [
  'The full dispatch board: teams, calls, clinic and the log',
  'Setup: teams, locations, equipment and the post schedule',
  'A live map of the event’s area (needs internet)',
  'Works offline once it’s open',
  'The event summary and export',
];
const NEEDS_SERVER = [
  'More than one dispatcher, or seeing it on another device',
  'Sign-ins for your team',
  'Saved venues and roster across events',
  'Map images and GIS import',
  'Live tracking',
];
