'use client';
import { useEffect, useState } from 'react';
import { useAuth } from './useauth';
import { DEFAULT_SECURITY_SETTINGS, lastKnownSettings, subscribeSecuritySettings, type SecuritySettings } from '@/lib/securitySettings';

/** The organization's security settings, live. `loading` until the first read for a signed-in account. */
export function useSecuritySettings(): { settings: SecuritySettings; loading: boolean } {
  const { user, ready } = useAuth();
  // The account, not the session: confirming a password renews a PocketBase session, and starting over then would
  // drop an admin's unsaved choices halfway through setting up two-step sign-in.
  const uid = user?.uid;
  const [settings, setSettings] = useState<SecuritySettings>(DEFAULT_SECURITY_SETTINGS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!ready) return;
    if (!uid) {
      setSettings(DEFAULT_SECURITY_SETTINGS);
      setLoading(false);
      return;
    }
    // A lost connection can take a while to show: the idle lock works from the last known settings until then.
    setSettings(lastKnownSettings());
    setLoading(true);
    return subscribeSecuritySettings((next) => {
      setSettings(next);
      setLoading(false);
    });
  }, [uid, ready]);

  return { settings, loading };
}
