import { describe, expect, it } from 'vitest';
import { emailTrust } from './emailTrust';

describe('emailTrust', () => {
  it('knows a confirmed address on both backends', () => {
    expect(emailTrust({ email: 'a@x.org', approvedEmail: '', verified: true })).toBe('confirmed');
    expect(emailTrust({ email: 'a@x.org', approvedEmail: '', emailVerified: true })).toBe('confirmed');
  });
  it('takes an approval only for the address it was given for', () => {
    expect(emailTrust({ email: 'Ann@x.org', approvedEmail: 'ann@x.org' })).toBe('approved');
    expect(emailTrust({ email: 'someone@x.org', approvedEmail: 'ann@x.org' })).toBe('waiting');
  });
  it('keeps accounts from before the check, and makes new ones wait', () => {
    expect(emailTrust({ email: 'a@x.org' })).toBe('before');
    expect(emailTrust({ email: 'a@x.org', approvedEmail: 'before' })).toBe('before');
    expect(emailTrust({ email: 'a@x.org', approvedEmail: '' })).toBe('waiting');
    expect(emailTrust(null)).toBe('waiting');
  });
});
