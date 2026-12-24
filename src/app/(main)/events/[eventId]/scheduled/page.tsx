'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Button } from '@heroui/react';
import { Calendar, Pencil, Play } from '@/components/ui/icons';
import type { Event } from '@/app/types';
import { useAuth } from '@/hooks/useauth';
import { useAdmin } from '@/hooks/useAdmin';
import LoadingScreen from '@/components/ui/loading-screen';
import { dbService } from '@/lib/services';
import { eventCalendarDay, formatEventDate, todayCalendarDay } from '@/lib/eventDate';
import { eventPath, isEventScheduled } from '@/lib/eventStatus';
import { saveCalendarEntry } from '@/lib/calendar';
import { scheduledEventEditPath } from '@/lib/newEvent';
import { useIsMobile } from '@/hooks/use-mobile';

/**
 * A scheduled event (set up ahead from the calendar, src/lib/calendar.ts): Launch makes it active and opens its
 * dispatch board; Edit setup reopens the event builder. Its owner or an admin can do either; anyone else who can see
 * it only reads what is planned.
 */
export default function ScheduledEventPage() {
  const router = useRouter();
  // Changing the setup is for computers; a phone can still launch it.
  const isPhone = useIsMobile();
  const eventId = useParams()?.eventId as string;
  const { user, ready } = useAuth();
  const { isAdmin } = useAdmin();
  const [event, setEvent] = useState<Event | null | undefined>(undefined);
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (ready && !user) {
      sessionStorage.setItem('redirectPath', `/events/${eventId}/scheduled`);
      router.push('/?login=true&error=auth');
    }
  }, [ready, user, eventId, router]);

  useEffect(() => {
    if (!user || !eventId) return;
    dbService
      .getDocument<Event>('events', eventId)
      .then((snap) => {
        const loaded = snap.exists && snap.data ? ({ ...snap.data, id: eventId } as Event) : null;
        // Already launched (or never scheduled): go where it normally opens.
        if (loaded && !isEventScheduled(loaded)) router.replace(eventPath(loaded));
        else setEvent(loaded);
      })
      .catch(() => setEvent(null));
  }, [user, eventId, router]);

  if (!ready || event === undefined) return <LoadingScreen label="Loading event…" />;
  if (!event) {
    return (
      <main className="flex min-h-[calc(100vh-3.5rem)] items-center justify-center bg-surface-deepest px-6 text-surface-light">
        <p>This event couldn&apos;t be opened. It may have been removed, or it isn&apos;t shared with you.</p>
      </main>
    );
  }

  const canManage = isAdmin || event.userId === user?.uid;
  const day = eventCalendarDay(event.date);
  const today = todayCalendarDay();
  const launch = async () => {
    setLaunching(true);
    setError('');
    try {
      await dbService.updateDocument('events', event.id, { status: 'active', updatedAt: new Date().toISOString() });
      if (isAdmin) await saveCalendarEntry({ ...event, status: 'active' });
      router.replace(`/events/${event.id}/dispatch`);
    } catch (err) {
      setError(`Couldn't launch the event: ${(err as Error).message}`);
      setLaunching(false);
    }
  };

  return (
    <main className="min-h-[calc(100vh-3.5rem)] bg-surface-deepest px-4 pb-10 pt-8 text-surface-light md:px-8">
      <div className="mx-auto max-w-[720px]" data-testid="scheduled-event">
        <p className="text-xs font-semibold uppercase tracking-wider text-status-blue">Scheduled</p>
        <h1 className="text-3xl font-bold">{event.name || 'Untitled event'}</h1>
        <p className="mb-6 text-surface-faint">
          {formatEventDate(event.date, 'No date')}
          {event.venue?.name ? ` · ${event.venue.name}` : ''}
          {' · '}
          {(event.staff?.length ?? 0) === 1 ? '1 team' : `${event.staff?.length ?? 0} teams`}
        </p>
        {day && day !== today && (
          <p className="mb-4 text-sm text-surface-faint">
            {day > today ? 'This event is set for a later day. ' : 'This event’s day has passed. '}
            Launching starts it now, on today&apos;s board.
          </p>
        )}
        {error && <p className="mb-4 text-sm text-status-red">{error}</p>}
        <div className="flex flex-wrap gap-2">
          {canManage && (
            <Button radius="lg" className="bg-accent text-accent-foreground" startContent={<Play className="h-4 w-4" />} isLoading={launching} onPress={launch} data-testid="scheduled-launch">
              Launch event
            </Button>
          )}
          {canManage && !isPhone && (
            <Button radius="lg" variant="flat" startContent={<Pencil className="h-4 w-4" />} onPress={() => router.push(scheduledEventEditPath(event.id))} data-testid="scheduled-edit">
              Edit setup
            </Button>
          )}
          <Button radius="lg" variant="light" startContent={<Calendar className="h-4 w-4" />} onPress={() => router.push(`/calendar?day=${encodeURIComponent(day)}`)}>
            Calendar
          </Button>
        </div>
        {!canManage && <p className="mt-4 text-sm text-surface-faint">Only the event&apos;s owner or an administrator can launch or change it.</p>}
      </div>
    </main>
  );
}
