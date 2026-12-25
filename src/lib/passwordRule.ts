/** What a new password must be. The rule itself is shared with the PocketBase server: pb_hooks/passwords/rule.js. */
import { MIN_PASSWORD, passwordProblem as problem } from '../../pb_hooks/passwords/rule';
import { ServiceError } from '@/lib/services/types';

export { MIN_PASSWORD };

export const passwordProblem: (password: string) => string | null = problem;

/** Throws what's wrong with a new password. */
export function checkNewPassword(password: string): void {
  const wrong = passwordProblem(password);
  if (wrong) throw new ServiceError('auth/weak-password', wrong);
}
