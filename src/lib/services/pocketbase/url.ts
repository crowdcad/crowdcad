/**
 * Where PocketBase is. NEXT_PUBLIC_POCKETBASE_URL is either a full address (http://192.168.1.20:8090) or
 * a path on this site (/pb) when a reverse proxy serves PocketBase next to the app, as the server stack
 * in deploy/server does. A path works for any domain, so one image fits every box: the browser resolves it
 * against the page, and the server, which can't, uses PB_URL (PocketBase's address inside the network).
 */

const LOCAL = 'http://127.0.0.1:8090';

const isPath = (url: string) => url.startsWith('/');
const trim = (url: string) => url.replace(/\/+$/, '');

/** PocketBase's address for this side: the browser's or the server's. */
export function pocketbaseUrl(configured = process.env.NEXT_PUBLIC_POCKETBASE_URL): string {
  if (typeof window === 'undefined') return serverPocketbaseUrl(configured);
  if (!configured) return LOCAL;
  return isPath(configured) ? `${window.location.origin}${trim(configured)}` : trim(configured);
}

/** PocketBase's address for server code: PB_URL, else a full NEXT_PUBLIC_POCKETBASE_URL. */
export function serverPocketbaseUrl(configured = process.env.NEXT_PUBLIC_POCKETBASE_URL): string {
  if (process.env.PB_URL) return trim(process.env.PB_URL);
  if (configured && !isPath(configured)) return trim(configured);
  return LOCAL;
}
