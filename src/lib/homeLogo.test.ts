import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/services', () => ({ auditLog: { record: vi.fn() }, dbService: {} }));
const { parseHomeLogo } = await import('./homeLogo');

describe('parseHomeLogo', () => {
  it('takes only a small image data URL', () => {
    expect(parseHomeLogo({ value: { dataUrl: 'data:image/png;base64,iVBORw0KGgo=' } })).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(parseHomeLogo({ value: { dataUrl: '' } })).toBeNull();
    expect(parseHomeLogo({ value: { dataUrl: 'javascript:alert(1)' } })).toBeNull();
    expect(parseHomeLogo({ value: { dataUrl: `data:image/png;base64,${'A'.repeat(400_000)}` } })).toBeNull();
    expect(parseHomeLogo(null)).toBeNull();
  });
});
