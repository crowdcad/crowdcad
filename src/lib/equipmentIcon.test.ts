import { describe, expect, it } from 'vitest';
import { sortByIconOrder } from './equipmentIcon';

describe('sortByIconOrder', () => {
  it('shows radio, bag, wheelchair, gurney, then AED', () => {
    const names = ['AED 1', 'Gurney 1', 'Wheelchair 2', 'Jump Bag', 'Radio 3', 'Wheelchair 10'].map((name) => ({ name }));
    expect(sortByIconOrder(names).map((e) => e.name)).toEqual(['Radio 3', 'Jump Bag', 'Wheelchair 2', 'Wheelchair 10', 'Gurney 1', 'AED 1']);
  });
});
