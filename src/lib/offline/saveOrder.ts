import { withTimeout } from './connection';

/**
 * Sends a board's changes one at a time, in the order they were made. Firestore tries a held-up save again on top of
 * whatever is there by then, so two at once could leave the older one standing.
 */
export function createSaveOrder() {
  let last: Promise<unknown> = Promise.resolve();
  return {
    run<T>(save: () => Promise<T>): Promise<T> {
      const result = last.then(save);
      last = result.catch(() => undefined);
      return result;
    },
    /** Resolves once every change made so far has been dealt with. */
    settled: (): Promise<unknown> => last,
  };
}

/**
 * Gives a save `ms` to finish. After that the caller puts the change back in line, so a late attempt must not write
 * it as well: `stillWanted` throws once the time is up.
 */
export async function saveWithin<T>(ms: number, save: (stillWanted: () => void) => Promise<T>): Promise<T> {
  let over = false;
  try {
    return await withTimeout(
      save(() => {
        if (over) throw new Error('This save ran out of time.');
      }),
      ms,
    );
  } finally {
    over = true;
  }
}
