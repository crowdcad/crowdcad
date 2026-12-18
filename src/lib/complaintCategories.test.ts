import { describe, expect, it } from 'vitest';
import {
  callComplaintCategory,
  callsPerThousand,
  formatPerThousand,
  classifyComplaint,
  complaintCategoryCounts,
  complaintReviewRows,
  complaintWords,
  suggestComplaintCategories,
  trackedCategories,
  withComplaintCategory,
} from './complaintCategories';

const cat = (text: string, notes?: string) => classifyComplaint(text, notes).category;

describe('classifyComplaint', () => {
  it.each([
    ['CP', 'cardiac'],
    ['60M chest pain radiating to L arm', 'cardiac'],
    ['SOB', 'respiratory'],
    ['asthma attack, used inhaler', 'respiratory'],
    ['Sz', 'neuro'],
    ['seizure hx epilepsy', 'neuro'],
    ['syncopal episode', 'syncope'],
    ['dizzy', 'syncope'],
    ['passed out in line', 'syncope'],
    ['heat exhaustion', 'heat'],
    ['ETOH', 'intoxication'],
    ['intoxicated female', 'intoxication'],
    ['ground level fall', 'injury'],
    ['ankle injury', 'injury'],
    ['lac to forehead', 'injury'],
    ['head injury', 'injury'],
    ['bee sting', 'allergic'],
    ['allergic rxn', 'allergic'],
    ['hypoglycemic diabetic', 'diabetic'],
    ['N/V', 'gi'],
    ['abd pain', 'gi'],
    ['panic attack', 'behavioral'],
    ['pregnant 32 wks', 'obgyn'],
    ['blister on heel', 'minor'],
    ['lost child', 'non-medical'],
    ['siezure', 'neuro'],
    ['vomitting', 'gi'],
  ])('%s is %s', (text, expected) => {
    expect(cat(text)).toBe(expected);
  });

  it('skips a phrase that is denied', () => {
    expect(cat('fall, denies chest pain')).toBe('injury');
    expect(cat('no loc, ankle pain')).toBe('injury');
  });

  it('falls back to the notes with low confidence, and says when nothing matched', () => {
    expect(classifyComplaint('medical', 'pt c/o nausea')).toMatchObject({ category: 'gi', confidence: 'low' });
    expect(classifyComplaint('unknown')).toEqual({ category: 'unclassified', confidence: 'none', matched: [] });
    expect(classifyComplaint('chest pain')).toMatchObject({ confidence: 'high' });
  });

  it('writes shorthand out and drops age and sex', () => {
    expect(complaintWords('45yom SOB w/ CP')).toEqual(['shortness', 'of', 'breath', 'chest', 'pain']);
  });
});

describe('review', () => {
  const calls = [
    { id: 'a', chiefComplaint: 'CP' },
    { id: 'b', chiefComplaint: 'cp ' },
    { id: 'c', chiefComplaint: 'not feeling well' },
    { id: 'd', chiefComplaint: 'fall', complaintCategory: 'injury' },
  ];

  it('groups the same wording, least certain first, and a set category wins over the guess', () => {
    const rows = complaintReviewRows(calls);
    expect(rows[0]).toMatchObject({ text: 'not feeling well', category: 'unclassified', reviewed: false });
    expect(rows.find((r) => r.text === 'CP')).toMatchObject({ callIds: ['a', 'b'], category: 'cardiac' });
    expect(rows[rows.length - 1]).toMatchObject({ text: 'fall', reviewed: true });
  });

  it('sets and clears a category on chosen calls', () => {
    const set = withComplaintCategory(calls, ['c'], 'syncope');
    expect(callComplaintCategory(set[2])).toBe('syncope');
    expect('complaintCategory' in withComplaintCategory(set, ['c'], null)[2]).toBe(false);
    expect(complaintCategoryCounts(set)).toEqual([
      { id: 'cardiac', label: 'Cardiac / chest pain', count: 2 },
      { id: 'syncope', label: 'Fainting / dizziness', count: 1 },
      { id: 'injury', label: 'Injury', count: 1 },
    ]);
  });

  it('gives calls per thousand only with an attendance', () => {
    expect(callsPerThousand(37, 42_000)).toBe(0.881);
    expect(callsPerThousand(5, undefined)).toBeNull();
  });

  it('shows per-1,000 rates with two decimals under 10 and one above', () => {
    expect(formatPerThousand(0.881)).toBe('0.88');
    expect(formatPerThousand(12.34)).toBe('12.3');
    expect(formatPerThousand(null)).toBe('–');
  });
});

describe('organization config', () => {
  const config = {
    hidden: ['minor'],
    custom: [{ id: 'c-lost-and-found', label: 'Lost and found' }],
    terms: { respiratory: ['vape*'], 'c-lost-and-found': ['wallet', 'phone found'] },
    restrict: true,
  };

  it('stops counting an untracked category, and counts added words and categories', () => {
    expect(classifyComplaint('blister on heel', undefined, config).category).toBe('unclassified');
    expect(classifyComplaint('vaping, coughing', undefined, config).category).toBe('respiratory');
    expect(classifyComplaint('found a wallet', undefined, config).category).toBe('c-lost-and-found');
  });

  it("takes a category's own name as that category", () => {
    expect(classifyComplaint('Lost and found', undefined, config)).toMatchObject({ category: 'c-lost-and-found', confidence: 'high' });
    expect(classifyComplaint('breathing', undefined, config).category).toBe('respiratory');
  });

  it('ranks the tracked categories for what is typed', () => {
    expect(suggestComplaintCategories('sob', config)[0]?.id).toBe('respiratory');
    expect(suggestComplaintCategories('inj', config)[0]?.id).toBe('injury');
    expect(suggestComplaintCategories('siezure', config)[0]?.id).toBe('neuro');
    expect(suggestComplaintCategories('', config).map((c) => c.id)).not.toContain('minor');
    expect(suggestComplaintCategories('', config).map((c) => c.id)).not.toContain('unclassified');
    expect(suggestComplaintCategories('lost', config)[0]?.id).toBe('c-lost-and-found');
  });

  it('lists tracked categories in order, with Unclassified last', () => {
    const ids = trackedCategories(config).map((c) => c.id);
    expect(ids.at(-1)).toBe('unclassified');
    expect(ids.at(-2)).toBe('c-lost-and-found');
    expect(ids).not.toContain('minor');
  });

  it('counts a category set in review even once it is no longer tracked', () => {
    const counts = complaintCategoryCounts([{ chiefComplaint: 'blister', complaintCategory: 'minor' }], config);
    expect(counts).toEqual([{ id: 'minor', label: 'Minor medical', count: 1 }]);
  });
});
