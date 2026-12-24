import { describe, expect, it } from 'vitest';
import { pageTitle } from './pageTitle';

describe('pageTitle', () => {
  it('names each page, most specific first', () => {
    expect(pageTitle('/events/abc/dispatch')).toBe('Dispatch | CrowdCAD');
    expect(pageTitle('/lite/events/local_1/dispatch')).toBe('Dispatch · Lite | CrowdCAD');
    expect(pageTitle('/venues/management')).toBe('Venue setup | CrowdCAD');
    expect(pageTitle('/venues/selection')).toBe('Venues | CrowdCAD');
  });

  it('leaves pages with their own title alone', () => {
    expect(pageTitle('/')).toBeNull();
    expect(pageTitle('/training')).toBeNull();
    expect(pageTitle('/roles-explained')).toBeNull();
  });
});
