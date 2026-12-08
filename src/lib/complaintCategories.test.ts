import { describe, expect, it } from 'vitest';
import {
  callComplaintCategory,
  callsPerThousand,
  classifyComplaint,
  complaintCategoryCounts,
  complaintReviewRows,
  complaintWords,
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
    expect(callsPerThousand(37, 42_000)).toBe(0.9);
    expect(callsPerThousand(5, undefined)).toBeNull();
  });
});
