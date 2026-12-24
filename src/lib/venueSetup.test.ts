import { describe, expect, it } from 'vitest';
import { venueStepsDone } from './venueSetup';

const layer = { id: 'l1', name: 'Floor 1', posts: [] };

describe('venueStepsDone', () => {
  it('counts what a venue saved before setupSteps existed holds', () => {
    expect(venueStepsDone({ name: 'Arena', layers: [layer] })).toEqual(['basics', 'review']);
    expect(
      venueStepsDone({ name: 'Arena', equipment: [{ id: 'e1', name: 'AED' } as never], vehiclesEnabled: true, layers: [{ ...layer, mapUrl: '/m.png', posts: ['Gate A'] as never }] }).sort()
    ).toEqual(['basics', 'equipment', 'locations', 'map', 'review', 'vehicles']);
  });

  it('keeps steps looked at and left empty', () => {
    expect(venueStepsDone({ name: 'Arena', layers: [layer], setupSteps: ['basics', 'vehicles', 'equipment'] })).toEqual(['basics', 'vehicles', 'equipment', 'review']);
  });
});
