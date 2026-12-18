import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/services', () => ({ dbService: {}, auditLog: { record: vi.fn() } }));

import { customCategoryId, parseComplaintSettings } from './complaintCategorySettings';
import { DEFAULT_COMPLAINT_CONFIG } from './complaintCategories';

describe('parseComplaintSettings', () => {
  it('reads nothing stored as the built-in list', () => {
    expect(parseComplaintSettings(null)).toBe(DEFAULT_COMPLAINT_CONFIG);
    expect(parseComplaintSettings({ key: 'complaints' })).toBe(DEFAULT_COMPLAINT_CONFIG);
  });

  it('keeps only known categories, trimmed words and a real switch', () => {
    const parsed = parseComplaintSettings({
      value: {
        hidden: ['minor', 'unclassified', 'nope', 'minor'],
        custom: [{ id: 'c-lost', label: '  Lost  item ' }, { id: 'bad', label: 'No prefix' }, { id: 'c-lost', label: 'Again' }],
        terms: { respiratory: [' vape* ', '', 'vape*'], unknown: ['x'], 'c-lost': ['wallet'] },
        restrict: 'yes',
      },
    });
    expect(parsed).toEqual({
      hidden: ['minor'],
      custom: [{ id: 'c-lost', label: 'Lost item' }],
      terms: { respiratory: ['vape*'], 'c-lost': ['wallet'] },
      restrict: false,
    });
  });

  it('makes an id from a name', () => {
    expect(customCategoryId('Lost & Found!')).toBe('c-lost-found');
  });
});
