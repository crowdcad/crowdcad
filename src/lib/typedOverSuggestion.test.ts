import { describe, expect, it } from 'vitest';
import { typedOverSuggestion } from './typedOverSuggestion';

describe('typedOverSuggestion', () => {
  const s = '80 m from Gate A';
  it('keeps only what was typed, wherever the caret was', () => {
    expect(typedOverSuggestion(s, `${s}S`)).toBe('S');
    expect(typedOverSuggestion(s, `S${s}`)).toBe('S');
    expect(typedOverSuggestion(s, '80 m frXom Gate A')).toBe('X');
  });
  it('clears the suggestion on a delete, and leaves it alone when nothing changed', () => {
    expect(typedOverSuggestion(s, '80 m from Gate ')).toBe('');
    expect(typedOverSuggestion(s, s)).toBe(s);
  });
  it('takes a whole replacement (select all, then type or paste)', () => {
    expect(typedOverSuggestion(s, 'Sec 121')).toBe('Sec 121');
  });
});
