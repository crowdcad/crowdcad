import { afterEach, describe, expect, it, vi } from 'vitest';
import { assert, AssertionError } from './assert';
import { postHolder, unitHolder, withCustody } from './equipmentCustody';
import { randomString } from './randomString';
import { pbDocRef } from './services/pocketbase/docPaths';

describe('assertions', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('are on in tests and throw only when the check fails', () => {
    expect(() => assert(() => true, 'fine')).not.toThrow();
    expect(() => assert(() => false, 'broken')).toThrow(AssertionError);
  });

  it('do nothing in a production build, unless it asks for them', async () => {
    const check = vi.fn(() => false);
    vi.stubEnv('NODE_ENV', 'production');
    vi.resetModules();
    (await import('./assert')).assert(check, 'off');
    expect(check).not.toHaveBeenCalled();

    vi.stubEnv('NEXT_PUBLIC_ASSERTIONS', 'on');
    vi.resetModules();
    const on = await import('./assert');
    expect(() => on.assert(check, 'on')).toThrow('Assertion failed: on');
  });

  it('catch impossible states in the code that uses them', () => {
    const eq = { id: 'e1', name: 'Gurney', status: 'Available', location: 'Staging', assignedTeam: null } as Parameters<typeof withCustody>[0];
    expect(() => withCustody(eq, { phase: 'staged', holder: unitHolder('Team 1') }, { t: 1, by: 'status' })).toThrow(AssertionError);
    expect(() => withCustody(eq, { phase: 'staged', holder: postHolder('Staging') }, { t: 1, by: 'status' })).not.toThrow();
    expect(() => randomString(8, '')).toThrow(AssertionError);
    expect(() => pbDocRef('events/e1/mci', '')).toThrow(AssertionError);
  });
});
