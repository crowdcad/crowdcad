'use client';
import { useCallback, useEffect, useState } from 'react';
import { useCachedState } from '@/lib/pageCache';
import { useAuth } from '@/hooks/useauth';
import { getCertifications, setCertifications, DEFAULT_CERTIFICATIONS } from '@/lib/certificationsService';

export function useCertifications() {
  const { user, ready } = useAuth();
  // Shared by every page that lists certifications, kept for the session and refreshed on each mount.
  const [certifications, setCertificationsState, cached] = useCachedState<string[]>(user ? `certifications:${user.uid}` : null, DEFAULT_CERTIFICATIONS);
  const [loading, setLoading] = useState(!cached);

  const refresh = useCallback(async () => {
    // Signed-out (lite/local mode): the settings doc requires auth to read,
    // so don't even try — just use the built-in list.
    if (!user) {
      setCertificationsState(DEFAULT_CERTIFICATIONS);
      setLoading(false);
      return;
    }
    try {
      setCertificationsState(await getCertifications());
    } catch {
      // Same shared-settings read every other signed-in user relies on —
      // if it's ever unreadable, fall back rather than surface an error.
      setCertificationsState(DEFAULT_CERTIFICATIONS);
    } finally {
      setLoading(false);
    }
  }, [user, setCertificationsState]);

  useEffect(() => {
    // Wait for auth to resolve before querying — firing while
    // request.auth is still null (e.g. on a hard refresh, before
    // onAuthStateChanged has reported the restored session) trips the
    // settings collection's `request.auth != null` rule and throws
    // "Missing or insufficient permissions" even for a user who is about
    // to be signed in a moment later.
    if (!ready) return;
    refresh();
  }, [ready, refresh]);

  const save = useCallback(async (list: string[]) => {
    await setCertifications(list);
    setCertificationsState(list);
  }, [setCertificationsState]);

  return { certifications, loading, save, refresh };
}
