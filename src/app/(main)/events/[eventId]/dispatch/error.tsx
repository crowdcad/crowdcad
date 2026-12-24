'use client';

import { useEffect } from 'react';
import { Button } from '@heroui/react';

/**
 * The dispatch board threw while rendering. Changes already saved are on the server, so reloading brings the
 * board back as everyone else sees it; this screen replaces a blank page with that way back.
 */
export default function DispatchError({ error }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('Dispatch board error:', error);
  }, [error]);

  return (
    <div className="flex min-h-[calc(100vh-72px)] items-center justify-center bg-surface-deepest px-6 text-center" data-testid="dispatch-error">
      <div className="flex w-full max-w-md flex-col items-center gap-3 rounded-lg border border-surface-liner bg-surface-deep px-6 py-6 shadow-2xl">
        <p className="text-xl font-semibold text-surface-light">The dispatch board hit an error</p>
        <p className="max-w-sm text-sm text-surface-light/80">
          Changes that were already saved are safe. Reload to get the board back; if it keeps happening, keep
          logging on paper and tell your admin.
        </p>
        <div className="mt-1 flex flex-wrap justify-center gap-2">
          <Button onPress={() => window.location.reload()} className="bg-accent text-accent-foreground hover:bg-accent/90" data-testid="dispatch-error-reload">
            Reload board
          </Button>
          <Button variant="flat" onPress={() => window.location.assign('/')} className="text-surface-light">
            Go to Home
          </Button>
        </div>
      </div>
    </div>
  );
}
