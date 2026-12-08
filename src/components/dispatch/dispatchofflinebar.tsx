'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { AlertTriangle } from '@/components/ui/icons';

const subscribe = (onChange: () => void) => {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
};

/** Whether the browser thinks it has a network connection. */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
}

/**
 * Says when the board is working without the server (src/lib/offline): with no connection, and while changes made
 * without one are still waiting to go out. Closing the tab then asks first, since an offline reload can't load
 * the page again.
 */
export default function DispatchOfflineBar({ waiting }: { waiting: number }) {
  const online = useOnline();

  useEffect(() => {
    if (!waiting) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [waiting]);

  if (online && !waiting) return null;
  const changes = `${waiting} change${waiting === 1 ? '' : 's'}`;
  const text = !online
    ? waiting
      ? `No connection. ${changes} kept on this computer will send when it's back. Keep this tab open.`
      : "No connection. Keep working: changes are kept on this computer and sent when it's back."
    : `Sending ${changes} made while offline…`;

  return (
    <div
      role="status"
      className="fixed bottom-3 left-1/2 z-[390] flex max-w-[90vw] -translate-x-1/2 items-center gap-2 border border-amber-500/60 bg-amber-950/95 px-3 py-1.5 text-sm text-amber-100 shadow-lg"
      data-testid="dispatch-offline-bar"
    >
      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
      <span>{text}</span>
    </div>
  );
}
