import { describe, expect, it } from 'vitest';
import type { Venue } from '@/app/types';
import { isStandardPost, isStandardSelection, venueStandardPosts, withStandard } from './standardPosts';

describe('standard posts', () => {
  it('marks and unmarks a location, turning a bare name into a point', () => {
    const marked = withStandard('Gate A', true);
    expect(marked).toEqual({ name: 'Gate A', x: null, y: null, standard: true });
    expect(isStandardPost(marked)).toBe(true);
    expect(withStandard(marked, false)).toEqual({ name: 'Gate A', x: null, y: null });
    expect(isStandardPost('Gate A')).toBe(false);
  });

  it("lists a venue's standard posts across layers", () => {
    const venue = {
      layers: [
        { id: 'a', name: 'Main', posts: [{ name: 'Gate', x: 1, y: 1, standard: true }, { name: 'Lot', x: 2, y: 2 }] },
        { id: 'b', name: 'Upper', posts: [{ name: 'Suite', x: null, y: null, standard: true }] },
      ],
    } as unknown as Venue;
    expect(venueStandardPosts(venue).map((p) => (typeof p === 'string' ? p : p.name))).toEqual(['Gate', 'Suite']);
    expect(venueStandardPosts(undefined)).toEqual([]);
  });

  it('tells whether a selection is exactly the standard set', () => {
    const standard = [{ name: 'Gate', x: null, y: null, standard: true }, { name: 'Suite', x: null, y: null, standard: true }];
    expect(isStandardSelection([standard[1]!, standard[0]!], standard)).toBe(true);
    expect(isStandardSelection([standard[0]!], standard)).toBe(false);
    expect(isStandardSelection([], [])).toBe(false);
  });
});
