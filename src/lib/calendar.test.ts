import { describe, expect, it } from 'vitest';
import type { Event } from '@/app/types';
import { calendarEntryOf, entriesToBackfill, monthWeeks } from './calendar';

const ev = (over: Partial<Event> = {}) =>
  ({ id: 'e1', name: 'Game', date: '2026-12-05T00:00:00.000Z', venue: { id: 'v1', name: 'Stadium' }, calls: [], ...over }) as unknown as Event;

describe('monthWeeks', () => {
  it('lays a month out in Sunday-first weeks', () => {
    const weeks = monthWeeks(2026, 11); // December 2026 starts on a Tuesday
    expect(weeks[0]).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks[weeks.length - 1]).toEqual(['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  });
});

describe('calendarEntryOf', () => {
  it('reads the calendar day, venue and status', () => {
    const now = Date.UTC(2026, 10, 30);
    expect(calendarEntryOf(ev({ status: 'scheduled' }), now)).toMatchObject({ id: 'e1', day: '2026-12-05', venueName: 'Stadium', status: 'scheduled' });
    expect(calendarEntryOf(ev({ ended: true }), now)?.status).toBe('ended');
    expect(calendarEntryOf(ev({ date: '' }), now)).toBeNull();
  });
});

describe('entriesToBackfill', () => {
  it('writes missing and changed entries, and skips drafts', () => {
    const now = Date.UTC(2026, 10, 30);
    const have = calendarEntryOf(ev({ status: 'scheduled' }), now)!;
    expect(entriesToBackfill([have], [ev({ status: 'scheduled' })], now)).toEqual([]);
    expect(entriesToBackfill([have], [ev({ status: 'active' })], now).map((e) => e.status)).toEqual(['active']);
    expect(entriesToBackfill([], [ev({ id: 'e2', status: 'draft' })], now)).toEqual([]);
    expect(entriesToBackfill([], [ev({ id: 'e3' })], now).map((e) => e.id)).toEqual(['e3']);
  });
});
