import { describe, expect, it } from 'vitest';
import { sortEquipment } from './teamSort';

const items = [
  { name: 'Wheelchair 10', status: 'Available' },
  { name: 'AED 2', status: 'In Use' },
  { name: 'Wheelchair 2', status: 'Available' },
];

describe('sortEquipment', () => {
  it('follows the teams’ sort', () => {
    expect(sortEquipment(items, 'asc').map((i) => i.name)).toEqual(['AED 2', 'Wheelchair 2', 'Wheelchair 10']);
    expect(sortEquipment(items, 'desc').map((i) => i.name)).toEqual(['Wheelchair 10', 'Wheelchair 2', 'AED 2']);
    expect(sortEquipment(items, 'availability').map((i) => i.name)).toEqual(['Wheelchair 2', 'Wheelchair 10', 'AED 2']);
  });
});
