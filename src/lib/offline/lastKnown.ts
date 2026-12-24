/** Small settings this browser last read from the server, to carry on with when it can't be reached. */
export function readLastKnown(key: string): unknown {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

export function writeLastKnown(key: string, value: unknown): void {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
  } catch {
    // Full or blocked storage: nothing to fall back on later.
  }
}
