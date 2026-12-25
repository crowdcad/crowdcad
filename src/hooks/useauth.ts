'use client';
import { useSyncExternalStore } from 'react';
import { setAuthCookie } from '@/lib/authCookie';
import { clearPageCache } from '@/lib/pageCache';
import { authService, dbService, isPocketbaseBackend, type ServiceUser } from '@/lib/services';
import { firstOf } from '@/extensions';
import { pruneSavedEvents } from '@/lib/offline/savedEvents';
import { DEFAULT_ROLE } from '@/lib/roles';

// Tracks which uids have already had their `users/{uid}` doc synced with
// email/displayName this session, so the merge write below only fires once
// per user. sessionStorage (not an in-memory Set) so the flag survives full-page
// navigations within the same tab — otherwise every navigation re-fires
// the write, since a fresh page load resets any module-level JS state.
const SYNCED_KEY_PREFIX = 'ccad-user-synced-';

function hasSyncedUser(uid: string): boolean {
  try {
    return sessionStorage.getItem(SYNCED_KEY_PREFIX + uid) === '1';
  } catch {
    return false;
  }
}

function markUserSynced(uid: string): void {
  try {
    sessionStorage.setItem(SYNCED_KEY_PREFIX + uid, '1');
  } catch {
    // sessionStorage unavailable — best-effort sync, safe to skip
  }
}

function clearUserSynced(uid: string): void {
  try {
    sessionStorage.removeItem(SYNCED_KEY_PREFIX + uid);
  } catch {
    // ignore
  }
}

type AuthState = { user: ServiceUser | null; ready: boolean };

// One auth listener for the whole tab, started by the first useAuth() and kept for the session. Every page reads
// the same answer, so a page you navigate to already knows who is signed in instead of waiting for Firebase to
// report it again (that wait is what showed a full-screen "Loading…" on every page change).
const NOT_READY: AuthState = { user: null, ready: false };
let state: AuthState = NOT_READY;
let started = false;
const listeners = new Set<() => void>();

function start() {
  if (started || typeof window === 'undefined') return;
  started = true;
  authService.onAuthStateChanged((u) => {
    // Another account (or none) must never see what the last one loaded.
    if (state.user && state.user.uid !== u?.uid) clearPageCache();
    // Boards saved on this computer go with the sign-in, and after a week (src/lib/offline/savedEvents.ts).
    pruneSavedEvents(u?.uid ?? null).catch(() => undefined);
    state = { user: u, ready: true };
    setAuthCookie(!!u);
    listeners.forEach((l) => l());

    // An account confined to its own pages (an extension's field login) only ever sees them; the rules deny it everything else anyway.
    const confined = u ? firstOf((x) => x.auth?.confinedTo?.(u.email)) : null;
    if (confined) {
      if (!confined.allows(window.location.pathname)) window.location.replace(confined.home);
      return;
    }

    // Best-effort sync so the users collection has enough info (email,
    // displayName) for the admin "Manage Admins" lookup — the doc is
    // otherwise only ever written with partial fields (phoneNumber, etc).
    // PocketBase's `users` collection is the built-in auth collection and
    // already has these as native fields — writing `email` there could
    // trigger its email-change/verification flow, so skip it there.
    if (u && !isPocketbaseBackend && !hasSyncedUser(u.uid)) {
      markUserSynced(u.uid);
      // A new account's record starts it as a responder (src/lib/roles.ts) with an address nobody has checked
      // (src/lib/emailTrust.ts); an existing one keeps both. The rules take the address again only once it's confirmed.
      dbService
        .getDocument('users', u.uid)
        .then((snap) =>
          dbService.setDocument<Record<string, unknown>>(
            'users',
            u.uid,
            snap.exists
              ? { displayName: u.displayName, ...(u.emailVerified ? { email: u.email, emailVerified: true } : {}) }
              : { email: u.email, displayName: u.displayName, role: DEFAULT_ROLE, approvedEmail: '' },
            { merge: true },
          ),
        )
        .catch(() => {
          clearUserSynced(u.uid);
        });
    }
  });
}

function subscribe(listener: () => void) {
  start();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The signed-in user. `ready` is false only until the first answer of the tab's first page load. */
export function useAuth(): AuthState {
  return useSyncExternalStore(subscribe, () => state, () => NOT_READY);
}
