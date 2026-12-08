'use client';

import { useEffect } from 'react';

/** Last resort when the root layout itself throws: plain markup, since the app's styles may not have loaded. */
export default function GlobalError({ error }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('App error:', error);
  }, [error]);

  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#111', color: '#eee', fontFamily: 'system-ui, sans-serif', textAlign: 'center', padding: 24 }}>
        <div style={{ maxWidth: 420 }}>
          <h1 style={{ fontSize: 20, margin: '0 0 8px' }}>CrowdCAD hit an error</h1>
          <p style={{ fontSize: 14, opacity: 0.8, margin: '0 0 16px' }}>
            Changes that were already saved are safe. Reload to try again.
          </p>
          <button type="button" onClick={() => window.location.reload()} style={{ padding: '8px 16px', fontSize: 14, cursor: 'pointer' }}>
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}
