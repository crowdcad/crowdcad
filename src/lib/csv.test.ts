import { describe, expect, it } from 'vitest';
import { csvCell, toCsv } from './csv';

describe('csvCell', () => {
  it('stops text a spreadsheet would run as a formula', () => {
    for (const text of ['=1+1', '+1 555', '-cmd', '@SUM(A1)', '\t=1']) expect(csvCell(text)).toBe(`'${text}`);
    expect(csvCell('=HYPERLINK("http://x","y")')).toBe(`"'=HYPERLINK(""http://x"",""y"")"`);
  });

  it('leaves numbers and ordinary text alone', () => {
    expect([-122.48, '-122.48', '-1e-7', 0, 'Gate 4 - north', null, undefined].map(csvCell)).toEqual(['-122.48', '-122.48', '-1e-7', '0', 'Gate 4 - north', '', '']);
  });

  it('quotes commas, quotes and line breaks', () => {
    expect(toCsv([['a,b', 'say "hi"'], ['two\nlines', 3]])).toBe('"a,b","say ""hi"""\n"two\nlines",3');
  });
});
