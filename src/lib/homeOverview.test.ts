import { describe, expect, it } from 'vitest';
import type { Event } from '@/app/types';
import type { CalendarEntry } from '@/lib/calendar';
import { greetingFor, homeOverview } from './homeOverview';

const NOW = new Date(2026, 11, 5, 14, 0).getTime();
const ev = (e: Partial<Event> & { id: string }) => ({ name: e.id, calls: [], staff: [], supervisor: [], ...e }) as unknown as Event;

describe('home overview', () => {
  it('splits running, ended and scheduled events', () => {
    const events = [
      ev({ id: 'live', venue: { name: 'Stadium' } as Event['venue'], staff: [{ team: 'A1' }, { team: 'A2' }] as Event['staff'], supervisor: [{ team: 'Sup 1' }] as Event['supervisor'], calls: [{ id: 'c1', status: 'Assigned' }, { id: 'c2', status: 'Resolved' }] as Event['calls'], createdAt: NOW - 3600_000 }),
      ev({ id: 'old', ended: true, endTime: NOW - 86400_000, calls: [{ id: 'c' }] as Event['calls'] }),
      ev({ id: 'older', ended: true, endTime: NOW - 2 * 86400_000 }),
      ev({ id: 'later', status: 'scheduled', date: '2026-12-12' }),
      ev({ id: 'gone', status: 'scheduled', date: '2026-12-01' }),
    ];
    const calendar: CalendarEntry[] = [
      { id: 'x', eventId: 'x', name: 'Not mine', day: '2026-12-08', status: 'scheduled' },
      { id: 'y', eventId: 'y', name: 'Done', day: '2026-12-09', status: 'ended' },
    ];
    const o = homeOverview(events, calendar, NOW);
    expect(o.live).toEqual([{ id: 'live', name: 'live', venue: 'Stadium', teams: 3, openCalls: 1, startedAt: NOW - 3600_000 }]);
    expect(o.past.map((p) => p.id)).toEqual(['old', 'older']);
    expect(o.past[0].calls).toBe(1);
    expect(o.upcoming).toEqual([
      { id: 'x', name: 'Not mine', day: '2026-12-08', canOpen: false },
      { id: 'later', name: 'later', day: '2026-12-12', canOpen: true },
    ]);
  });

  it('lists only events that started in the past 7 days as running now', () => {
    const events = [ev({ id: 'recent', createdAt: NOW - 6 * 86400_000 }), ev({ id: 'stale', createdAt: NOW - 8 * 86400_000 }), ev({ id: 'undated' })];
    expect(homeOverview(events, [], NOW).live.map((e) => e.id)).toEqual(['recent']);
  });

  it('greets by the time of day', () => {
    expect(greetingFor(new Date(2026, 0, 1, 9))).toBe('Good morning');
    expect(greetingFor(new Date(2026, 0, 1, 13))).toBe('Good afternoon');
    expect(greetingFor(new Date(2026, 0, 1, 20))).toBe('Good evening');
  });
});
