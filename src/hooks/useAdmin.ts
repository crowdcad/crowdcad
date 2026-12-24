'use client';
import { useEffect, useSyncExternalStore } from 'react';
import { useAuth } from './useauth';
import { dbService } from '@/lib/services';
import type { UserDoc } from '@/lib/userDoc';
import { roleOf, type Role } from '@/lib/roles';
import { answerWait, isConnectionError } from '@/lib/offline/connection';

// The last answer for each user, so after a reload the navbar starts from it instead of "not admin" until the
// subscription answers: admin-only links don't blink out. Kept in this browser, so opening the site while the
// server can't be reached starts from it too. `loading` still waits for the real answer, and access itself is decided by the database rules, never by this.
const CACHE_KEY = 'ccad-is-admin';
const lastKnown = new Map<string, boolean>();
function cachedIsAdmin(uid: string | undefined): boolean {
  if (!uid) return false;
  if (lastKnown.has(uid)) return lastKnown.get(uid)!;
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(CACHE_KEY) === uid;
  } catch {
    return false;
  }
}
function remember(uid: string, isAdmin: boolean) {
  lastKnown.set(uid, isAdmin);
  try {
    if (isAdmin) window.localStorage.setItem(CACHE_KEY, uid);
    else if (window.localStorage.getItem(CACHE_KEY) === uid) window.localStorage.removeItem(CACHE_KEY);
  } catch {
    // storage unavailable: the in-memory answer still covers page changes
  }
}

// The last role too, so role-gated links don't blink on reload either.
const ROLE_CACHE_KEY = 'ccad-role';
const lastRole = new Map<string, Role>();
function cachedRole(uid: string | undefined): Role {
  if (!uid) return 'responder';
  if (lastRole.has(uid)) return lastRole.get(uid)!;
  try {
    const [who, role] = (window.localStorage.getItem(ROLE_CACHE_KEY) ?? '').split(':');
    if (who === uid && role) return role as Role;
  } catch {
    // storage unavailable
  }
  return cachedIsAdmin(uid) ? 'admin' : 'responder';
}
function hasCachedRole(uid: string): boolean {
  if (lastRole.has(uid)) return true;
  try {
    return (window.localStorage.getItem(ROLE_CACHE_KEY) ?? '').startsWith(`${uid}:`);
  } catch {
    return false;
  }
}
function rememberRole(uid: string, role: Role) {
  lastRole.set(uid, role);
  try {
    window.localStorage.setItem(ROLE_CACHE_KEY, `${uid}:${role}`);
  } catch {
    // in-memory answer still covers page changes
  }
}

type AdminState = { uid: string | null; isAdmin: boolean; role: Role; loading: boolean };

// One subscription to the signed-in user's doc for the whole tab, shared by every useAdmin(): a page you navigate
// to already has the answer. It is a live subscription rather than a one-time get(): right after sign-in the ID
// token Firestore uses may not have propagated yet, so the first read can fail with permission-denied even though
// the user really is signed in; the SDK retries a subscription on its own. If it errors anyway, the next page that
// mounts useAdmin() subscribes again.
let state: AdminState = { uid: null, isAdmin: false, role: 'responder', loading: true };
let unsubscribe: (() => void) | null = null;
let waiting: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function emit(next: AdminState) {
  state = next;
  listeners.forEach((l) => l());
}

function follow(uid: string | null) {
  if (uid === state.uid && (unsubscribe || !uid)) return;
  clearTimeout(waiting);
  unsubscribe?.();
  unsubscribe = null;
  if (!uid) return emit({ uid: null, isAdmin: false, role: 'responder', loading: false });
  if (uid !== state.uid) emit({ uid, isAdmin: cachedIsAdmin(uid), role: cachedRole(uid), loading: true });
  // A lost connection can take a while to show, and the board waits on this: carry on with the last known role.
  const carryOn = () => {
    if (state.uid === uid && state.loading) emit({ uid, isAdmin: cachedIsAdmin(uid), role: cachedRole(uid), loading: false });
  };
  waiting = setTimeout(() => hasCachedRole(uid) && carryOn(), answerWait());
  unsubscribe = dbService.subscribeToDocument<UserDoc>(
    'users',
    uid,
    (snap) => {
      const isAdmin = Boolean(snap.exists && snap.data?.isAdmin);
      const role = roleOf(snap.data, snap.exists);
      clearTimeout(waiting);
      remember(uid, isAdmin);
      rememberRole(uid, role);
      emit({ uid, isAdmin, role, loading: false });
    },
    (error) => {
      if (state.uid !== uid) return;
      // Not reaching the server says nothing about the account: keep its last known role. The subscription goes on.
      if (isConnectionError(error)) return carryOn();
      unsubscribe = null;
      emit({ uid, isAdmin: false, role: 'responder', loading: false });
    },
  );
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAdmin(): { isAdmin: boolean; loading: boolean } {
  const { user, ready } = useAuth();
  const uid = user?.uid ?? null;
  const s = useSyncExternalStore(subscribe, () => state, () => state);
  useEffect(() => {
    if (ready) follow(uid);
  }, [ready, uid]);

  if (!ready) return { isAdmin: cachedIsAdmin(user?.uid), loading: true };
  if (!uid) return { isAdmin: false, loading: false };
  // Until the shared subscription has switched to this user, start from their last known answer.
  if (s.uid !== uid) return { isAdmin: cachedIsAdmin(uid), loading: true };
  return { isAdmin: s.isAdmin, loading: s.loading };
}

/** The signed-in account's role (src/lib/roles.ts), from the same shared subscription as useAdmin. */
export function useRole(): { role: Role; loading: boolean } {
  const { user, ready } = useAuth();
  const uid = user?.uid ?? null;
  const s = useSyncExternalStore(subscribe, () => state, () => state);
  useEffect(() => {
    if (ready) follow(uid);
  }, [ready, uid]);

  if (!ready) return { role: cachedRole(user?.uid), loading: true };
  if (!uid) return { role: 'responder', loading: false };
  if (s.uid !== uid) return { role: cachedRole(uid), loading: true };
  return { role: s.role, loading: s.loading };
}
