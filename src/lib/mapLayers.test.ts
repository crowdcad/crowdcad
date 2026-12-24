import { describe, expect, it } from 'vitest';
import { cleanHidden, hiddenPlaces, setLayerShown, setPlaceShown } from './mapLayers';

describe('map layers', () => {
  it('keeps only known kinds from a stored value', () => {
    expect(cleanHidden(['teams', 'nope', 'calls', 'zones', 'teams'])).toEqual(['zones', 'calls', 'teams']);
    expect(cleanHidden('teams')).toEqual([]);
    expect(cleanHidden(null)).toEqual([]);
  });

  it('shows and hides a kind', () => {
    expect(setLayerShown([], 'teams', false)).toEqual(['teams']);
    expect(setLayerShown(['teams', 'zones'], 'teams', true)).toEqual(['zones']);
    expect(setLayerShown(['zones'], 'zones', false)).toEqual(['zones']);
  });

  it('hides one group of locations at a time', () => {
    const present = ['post', 'clinic', 'restroom'] as const;
    const one = setPlaceShown(['zones'], 'restroom', false, present);
    expect(one).toEqual(['zones', 'place:restroom']);
    expect([...hiddenPlaces(one)]).toEqual(['restroom']);
    // The last one hidden is the same as hiding Locations.
    expect(setPlaceShown(['place:post', 'place:clinic'], 'restroom', false, present)).toEqual(['posts']);
    // One shown while all are hidden: the rest stay hidden.
    expect(setPlaceShown(['posts'], 'clinic', true, present)).toEqual(['place:post', 'place:restroom']);
    expect(setLayerShown(['place:post', 'teams'], 'posts', true)).toEqual(['teams']);
    expect(cleanHidden(['place:restroom', 'place:nope'])).toEqual(['place:restroom']);
  });
});
