import { describe, expect, it } from 'vitest';
import type { Event } from '@/app/types';
import { EVENT_SIZE_LIMIT, eventSize, utf8Length } from './eventSize';

const event = (over: Record<string, unknown>) => over as unknown as Event;

describe('eventSize', () => {
  it('counts UTF-8 bytes', () => {
    for (const s of ['', 'abc', 'é', '漢字', '🚑 a']) expect(utf8Length(s)).toBe(new TextEncoder().encode(s).length);
  });
  it('counts a Firestore document by its published rules', () => {
    // The page's own example: task "Learn Cloud Firestore", without the document's name (44 bytes).
    expect(eventSize(event({ type: 'Personal', done: false, priority: 1, description: 'Learn Cloud Firestore' }), false).bytes).toBe(71 + 32);
    expect(eventSize(event({ calls: [{ n: 1 }, { n: 2 }], gone: undefined }), false).bytes).toBe(32 + 6 + 2 * (32 + 2 + 8));
  });
  it('counts the fullest field on PocketBase, where each has the limit to itself', () => {
    const half = 'x'.repeat(EVENT_SIZE_LIMIT / 2 - 4);
    expect(eventSize(event({ name: 'Game', calls: [half], staff: [half] }), true).share).toBe(0.5);
    expect(eventSize(event({ name: 'Game' }), true).bytes).toBe(0);
  });
});
