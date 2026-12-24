/**
 * Telling "the server couldn't be reached" from "the server said no". The first waits and is tried again; the
 * second is reported. Used by the board's waiting changes, the role and security settings, and the idle lock.
 */

/** Codes both backends give when nothing answered, or something in front of the server answered for it. */
const UNREACHABLE = new Set([
  'unavailable',
  'deadline-exceeded',
  'auth/network-request-failed',
  'pocketbase/0',
  // A proxy (Caddy) that is up while PocketBase is down or restarting.
  'pocketbase/502',
  'pocketbase/503',
  'pocketbase/504',
  // Too many requests at once: the same change goes through a moment later.
  'pocketbase/429',
]);

export function isConnectionError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (!error || typeof error !== 'object') return false;
  const { code, message, name } = error as { code?: unknown; message?: unknown; name?: unknown };
  if (name === 'OfflineTimeout') return true;
  if (typeof code === 'string' && UNREACHABLE.has(code)) return true;
  // failed-precondition is Firestore's "client is offline" for a transaction's read.
  if (code === 'failed-precondition') return /offline/i.test(String(message));
  return typeof message === 'string' && /offline|network|failed to fetch|load failed|timed? ?out/i.test(message);
}

/** How long to wait for the server before carrying on with what this browser last knew: not at all when offline. */
export const answerWait = (): number => (typeof navigator !== 'undefined' && navigator.onLine === false ? 0 : 3000);

/** Rejects with an OfflineTimeout once `ms` pass, so a request the network swallowed doesn't hang the page. */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error('Timed out reaching the server.');
      error.name = 'OfflineTimeout';
      reject(error);
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Whether anything answers at this site: any answer counts, whatever it says. */
export async function siteReachable(ms = 4000): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  try {
    const res = await withTimeout(fetch('/health', { cache: 'no-store' }), ms);
    return ![502, 503, 504].includes(res.status);
  } catch {
    return false;
  }
}
