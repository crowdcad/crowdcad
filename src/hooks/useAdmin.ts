'use client';
import { useEffect, useState } from 'react';
import { useAuth } from './useauth';
import { dbService } from '@/lib/services';
import type { UserDoc } from '@/lib/userDoc';

// The last answer for each user, so a navbar mounted on the next page (or after a reload) starts from it instead
// of "not admin" until the subscription answers: admin-only links don't blink out. `loading` still waits for the
// real answer, and access itself is decided by the database rules, never by this.
const CACHE_KEY = 'ccad-is-admin';
const lastKnown = new Map<string, boolean>();
function cachedIsAdmin(uid: string | undefined): boolean {
  if (!uid) return false;
  if (lastKnown.has(uid)) return lastKnown.get(uid)!;
  try {
    return typeof window !== 'undefined' && window.sessionStorage.getItem(CACHE_KEY) === uid;
  } catch {
    return false;
  }
}
function remember(uid: string, isAdmin: boolean) {
  lastKnown.set(uid, isAdmin);
  try {
    if (isAdmin) window.sessionStorage.setItem(CACHE_KEY, uid);
    else if (window.sessionStorage.getItem(CACHE_KEY) === uid) window.sessionStorage.removeItem(CACHE_KEY);
  } catch {
    // storage unavailable: the in-memory answer still covers page changes
  }
}

export function useAdmin() {
  const { user, ready } = useAuth();
  const [isAdmin, setIsAdmin] = useState(() => cachedIsAdmin(user?.uid));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      setIsAdmin(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    setIsAdmin(cachedIsAdmin(user.uid));
    // A live subscription rather than a one-time get(): right after sign-in
    // there's a window where the ID token Firestore uses hasn't finished
    // propagating yet, so the very first read can fail with
    // permission-denied even though the user really is signed in. A
    // one-time fetch has no way to recover from that (it resolves to "not
    // admin" and just stays that way until something re-triggers the
    // effect, e.g. a full page reload) — a subscription keeps the
    // connection open and the SDK retries automatically, so it corrects
    // itself within the same page load once the token is ready.
    const unsubscribe = dbService.subscribeToDocument<UserDoc>(
      'users',
      user.uid,
      (snap) => {
        const admin = Boolean(snap.exists && snap.data?.isAdmin);
        remember(user.uid, admin);
        setIsAdmin(admin);
        setLoading(false);
      },
      () => {
        setIsAdmin(false);
        setLoading(false);
      }
    );

    return unsubscribe;
  }, [user, ready]);

  return { isAdmin, loading };
}
