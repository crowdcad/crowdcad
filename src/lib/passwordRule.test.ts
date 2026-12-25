import { describe, expect, it } from 'vitest';
import { passwordProblem } from './passwordRule';

describe('passwordProblem', () => {
  it.each(['short', 'elevenchars', 'a'.repeat(72), 'é'.repeat(40)])('refuses a wrong length: %s', (p) => expect(passwordProblem(p)).toMatch(/characters/));

  it.each([
    'password1234', 'Password2026!', 'P@ssw0rd2026!', 'passwordpassword', '123456789012', '1234qwer5678', 'qwertyuiop12', 'aaaaaaaaaaaa',
    'abcabcabcabc', 'iloveyou1234', 'Welcome-2026!', 'crowdcad2026!!', 'dispatchadmin1', 'Summer2026!!!', '1q2w3e4r5t6y', 'letmein!!!!!!', '!!!!2026!!!!',
  ])('refuses a common one: %s', (p) => expect(passwordProblem(p)).toMatch(/guess|unrelated/));

  it.each(['tidy lamp orbit seven', 'gravel-moss-kettle', 'x7Kq9vTmZ2pL', 'SecurePass123!', 'TestPassword123?x', 'Müllabfuhr am Dienstag', '8301957264401857'])(
    'takes a good one: %s',
    (p) => expect(passwordProblem(p)).toBeNull(),
  );
});
