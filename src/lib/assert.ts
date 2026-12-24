/**
 * Runtime checks of things that must always be true in our own code: a failed one is a bug here, never bad input
 * (validate that where it comes in). They run in development, in unit tests and in the E2E builds
 * (NEXT_PUBLIC_ASSERTIONS=on) and do nothing in a normal production build, so a live board never stops on one.
 */
export const ASSERTIONS_ON = process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_ASSERTIONS === 'on';

export class AssertionError extends Error {
  constructor(message: string) {
    super(`Assertion failed: ${message}`);
    this.name = 'AssertionError';
  }
}

/** Throws when `check` is false, where assertions are on. `check` is a function so production never computes it. */
export function assert(check: () => boolean, message: string): void {
  if (ASSERTIONS_ON && !check()) throw new AssertionError(message);
}
