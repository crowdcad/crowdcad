'use client';
import { useCallback, useState } from 'react';

/**
 * What pages last loaded, kept in memory for the tab's session so a page you come back to shows it at once and
 * refreshes underneath (stale-while-revalidate). Keys carry the signed-in uid, and signing out empties it
 * (useauth.ts). A full reload starts empty.
 */
const cache = new Map<string, unknown>();

export function clearPageCache(): void {
  cache.clear();
}

/** useState whose value outlives the page: it starts from what `key` last held and every set is remembered. A null key (e.g. no user yet) is plain state. */
export function useCachedState<T>(key: string | null, initial: T): [T, (next: T | ((prev: T) => T)) => void, boolean] {
  const read = useCallback((): T => (key !== null && cache.has(key) ? (cache.get(key) as T) : initial), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const [entry, setEntry] = useState(() => ({ key, value: read() }));
  const value = entry.key === key ? entry.value : read();
  const set = useCallback(
    (next: T | ((prev: T) => T)) =>
      setEntry((prev) => {
        const base = prev.key === key ? prev.value : read();
        const v = typeof next === 'function' ? (next as (p: T) => T)(base) : next;
        if (key !== null) cache.set(key, v);
        return { key, value: v };
      }),
    [key, read],
  );
  return [value, set, key !== null && cache.has(key)];
}
