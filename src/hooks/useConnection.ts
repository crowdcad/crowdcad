'use client';
import { useCallback, useEffect, useState } from 'react';
import { serverReachable } from '@/lib/offline/serverReachable';

const CHECK_MS = 60_000;
const CHECK_WHEN_DOWN_MS = 10_000;

/**
 * Whether the server answers. A network can be up with the server down, so this asks now and then, sooner while it
 * is down; `report` takes what the page's own requests found out.
 */
export function useConnection(enabled: boolean): { connected: boolean; since: number | null; report: (connected: boolean) => void } {
  const [lostAt, setLostAt] = useState<number | null>(null);
  const report = useCallback((connected: boolean) => setLostAt((at) => (connected ? null : (at ?? Date.now()))), []);
  const connected = lostAt === null;

  // Ask once on opening: a page can come from its saved copy on a network that has no internet behind it, which the
  // browser still calls online.
  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    void serverReachable().then((reachable) => {
      if (!stopped) report(reachable);
    });
    return () => {
      stopped = true;
    };
  }, [enabled, report]);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    const check = async () => {
      const reachable = await serverReachable();
      if (!stopped) report(reachable);
    };
    const onOffline = () => report(false);
    const onOnline = () => void check();
    if (!navigator.onLine) report(false);
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void check();
    }, connected ? CHECK_MS : CHECK_WHEN_DOWN_MS);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [enabled, connected, report]);

  return { connected, since: lostAt, report };
}
