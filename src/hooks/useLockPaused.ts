'use client';
import { useSyncExternalStore } from 'react';

// Set by the idle lock, shown by the board's status.
let paused = false;
const listeners = new Set<() => void>();

export function setLockPaused(next: boolean) {
  if (next === paused) return;
  paused = next;
  listeners.forEach((l) => l());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The idle lock is on, but holds off because nobody could unlock the screen with no connection. */
export function useLockPaused(): boolean {
  return useSyncExternalStore(subscribe, () => paused, () => false);
}
