'use client';
import { useEffect, useSyncExternalStore } from 'react';
import { useAuth } from './useauth';
import { DEFAULT_COMPLAINT_CONFIG, type ComplaintCategoryConfig } from '@/lib/complaintCategories';
import { subscribeComplaintSettings } from '@/lib/complaintCategorySettings';
import type { Unsubscribe } from '@/lib/services';

/*
 * The organization's complaint categories, live. Every call card's complaint field reads them, so one
 * subscription is shared by all of them and closes when the last one unmounts.
 */
let config: ComplaintCategoryConfig = DEFAULT_COMPLAINT_CONFIG;
let users = 0;
let stop: Unsubscribe | null = null;
const listeners = new Set<() => void>();

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

function open() {
  if (users++ === 0) {
    stop = subscribeComplaintSettings((next) => {
      config = next;
      listeners.forEach((l) => l());
    });
  }
  return () => {
    if (--users === 0) {
      stop?.();
      stop = null;
    }
  };
}

/** The complaint category config; the built-in list when signed out (local mode) or until it loads. */
export function useComplaintCategories(): ComplaintCategoryConfig {
  const { user, ready } = useAuth();
  const signedIn = ready && !!user;
  useEffect(() => (signedIn ? open() : undefined), [signedIn]);
  const live = useSyncExternalStore(subscribe, () => config, () => DEFAULT_COMPLAINT_CONFIG);
  return signedIn ? live : DEFAULT_COMPLAINT_CONFIG;
}
