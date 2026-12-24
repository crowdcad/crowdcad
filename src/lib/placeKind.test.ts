import { describe, expect, it } from 'vitest';
import { placeGroupOf, placeGroupsIn, placeKindOf } from './placeKind';

describe('placeKindOf', () => {
  it.each([
    ['North Restrooms', 'restroom'],
    ['Porta-potties', 'restroom'],
    ['Water Refill 2', 'water'],
    ['Food Court', 'food'],
    ['Main Stage', 'stage'],
    ['Elevator B', 'elevator'],
    ['Stairwell 4', 'stairs'],
    ['Escalator', 'stairs'],
    ['Gate A', 'gate'],
    ['Lot C', 'parking'],
    ['Command Post', 'command'],
    ['Info Tent', 'info'],
  ])('%s is %s', (name, kind) => expect(placeKindOf(name)).toBe(kind));

  it('leaves other names alone', () => {
    for (const name of ['Section 112', 'Ambulance Staging', 'Waterfront', 'Pilot House', '', undefined]) expect(placeKindOf(name)).toBeNull();
  });
});

describe('place groups', () => {
  const posts = new Set(['Gate A']);
  it('puts clinics and posts first, whatever they are called', () => {
    expect(placeGroupOf({ name: 'Stage Clinic', isClinic: true }, posts)).toBe('clinic');
    expect(placeGroupOf({ name: 'Gate A' }, posts)).toBe('post');
    expect(placeGroupOf({ name: 'Gate B' }, posts)).toBe('gate');
  });
  it('lists only what is there', () => {
    expect(placeGroupsIn(['Lawn', { name: 'Restroom' }, { name: 'Gate A' }, { name: 'Tent', isClinic: true }], posts)).toEqual(['post', 'clinic', 'restroom', 'other']);
  });
});
