/*
 * Lets a dispatch board open and reload with no connection. Registered by boards only
 * (src/lib/offline/appCopy.ts), as /sw.js?v=<build>, so each build installs its own.
 *
 * - The app's built files (names carry a hash) are saved at install and served from the copy.
 * - Pages come from the server; the saved copy is used when it can't be reached or takes too long.
 * - Everything else is left alone: no API answer, sign-in or redirect is ever saved.
 * - A new version downloads in the background and takes over once every CrowdCAD tab is closed, never mid-event.
 */
self.CCAD_OFFLINE = true;

const VERSION = new URL(self.location.href).searchParams.get('v');
const FILES = 'ccad-files';
const PAGES = 'ccad-pages';
/** Venue map images of the events saved on this computer; the page deletes it with the last of them. */
const IMAGES = 'ccad-images';
const LIST = '/offline/files';
const LAST_LIST = '/offline/files?last';
const PAGE_WAIT_MS = 4000;
const MAX_PAGES = 30;
const LOOSE = { ignoreSearch: true, ignoreVary: true };

const usable = (res) => res.ok && !res.redirected && res.type === 'basic';

async function savePage(path) {
  const res = await fetch(path, { credentials: 'same-origin', cache: 'no-store' });
  if (!usable(res) || !(res.headers.get('content-type') || '').includes('text/html')) return false;
  const pages = await caches.open(PAGES);
  await pages.delete(path, LOOSE);
  await pages.put(path, res);
  const kept = await pages.keys();
  // Oldest first; the no-connection page stays.
  const old = kept.filter((r) => new URL(r.url).pathname !== '/offline').slice(0, Math.max(0, kept.length - MAX_PAGES));
  await Promise.all(old.map((r) => pages.delete(r)));
  return true;
}

/** Saves this build's files. Fails as a whole when one can't be had, and is then tried again on the next visit. */
async function install() {
  const res = await fetch(`${LIST}?v=${VERSION}`, { cache: 'no-store' });
  if (!usable(res)) throw new Error('No list of files.');
  const { files } = await res.clone().json();
  const cache = await caches.open(FILES);
  const have = new Set((await cache.keys()).map((r) => new URL(r.url).pathname));
  const queue = files.filter((f) => !f.startsWith('/_next/') || !have.has(f));
  const worker = async () => {
    for (let f = queue.shift(); f; f = queue.shift()) {
      const file = await fetch(f, { cache: f.startsWith('/_next/') ? 'default' : 'no-cache' });
      if (!usable(file)) throw new Error(`Could not save ${f}`);
      await cache.put(f, file);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  await cache.put(`${LIST}?next`, res);
  if (!(await savePage('/offline'))) throw new Error('Could not save the offline page.');
  // Pages saved from the last build ask for its files; save them again from this one.
  const pages = await (await caches.open(PAGES)).keys();
  await Promise.all(pages.map((r) => savePage(new URL(r.url).pathname).catch(() => false)));
}

const listed = async (cache, name) => {
  const res = await cache.match(name);
  return res ? (await res.clone().json()).files : [];
};

/** This build's files and the one before it stay (a page saved then may still ask for them); the rest go. */
async function activate() {
  const cache = await caches.open(FILES);
  const current = await cache.match(LIST);
  const next = await cache.match(`${LIST}?next`);
  if (next) {
    if (current) await cache.put(LAST_LIST, current);
    await cache.put(LIST, next);
    await cache.delete(`${LIST}?next`);
  }
  const keep = new Set([...(await listed(cache, LIST)), ...(await listed(cache, LAST_LIST)), LIST]);
  if (keep.size > 1) {
    for (const r of await cache.keys()) if (!keep.has(new URL(r.url).pathname)) await cache.delete(r);
  }
  await self.clients.claim();
}

self.addEventListener('install', (event) => event.waitUntil(VERSION ? install() : Promise.resolve()));
self.addEventListener('activate', (event) => event.waitUntil(activate()));

/** Venue maps can sit on another host that doesn't let scripts read them: such a copy can only be shown, which is enough. */
async function saveImage(url) {
  const cache = await caches.open(IMAGES);
  if (await cache.match(url)) return true;
  const res = await fetch(url, { mode: 'cors' })
    .then((r) => (r.ok ? r : Promise.reject(new Error(String(r.status)))))
    .catch(() => fetch(url, { mode: 'no-cors' }));
  if (!res.ok && res.type !== 'opaque') return false;
  await cache.put(url, res);
  return true;
}

/** A board asks for its own page to be saved (moving inside the app never loads it as a page), and its venue maps. */
self.addEventListener('message', (event) => {
  const { type, path, urls } = event.data || {};
  if (type === 'save-images' && Array.isArray(urls)) {
    const answer = (ok) => event.ports[0] && event.ports[0].postMessage({ ok });
    event.waitUntil(Promise.all(urls.map(saveImage)).then((all) => answer(all.every(Boolean)), () => answer(false)));
    return;
  }
  if (type !== 'save-page' || typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//')) return;
  const reply = (ok) => event.ports[0] && event.ports[0].postMessage({ ok });
  event.waitUntil(savePage(path).then(reply, () => reply(false)));
});

async function page(event) {
  const url = new URL(event.request.url);
  const pages = await caches.open(PAGES);
  const saved = await pages.match(url.pathname, LOOSE);
  const fromServer = fetch(event.request);
  // The late answer of a request nobody waits for any more.
  fromServer.catch(() => undefined);
  try {
    const res = await (saved
      ? Promise.race([fromServer, new Promise((_, reject) => setTimeout(() => reject(new Error('Too slow')), PAGE_WAIT_MS))])
      : fromServer);
    // A proxy answering for an app that is down.
    if (![502, 503, 504].includes(res.status)) return res;
    return saved || res;
  } catch (error) {
    if (saved) return saved;
    const offline = await pages.match('/offline', LOOSE);
    if (offline) return offline;
    throw error;
  }
}

async function builtFile(request) {
  const cache = await caches.open(FILES);
  return (await cache.match(request, { ignoreVary: true })) || fetch(request);
}

/** Sounds and images from /public, whose names stay the same between builds. */
async function publicFile(request) {
  try {
    return await fetch(request);
  } catch (error) {
    const saved = await (await caches.open(FILES)).match(new URL(request.url).pathname, LOOSE);
    if (!saved) throw error;
    // Audio asks for a range; some browsers won't play a whole file in answer.
    const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range') || '');
    if (!range) return saved;
    const body = await saved.arrayBuffer();
    const start = Number(range[1]);
    const end = Math.min(range[2] ? Number(range[2]) : Infinity, body.byteLength - 1);
    return new Response(body.slice(start, end + 1), {
      status: 206,
      headers: { 'Content-Type': saved.headers.get('content-type') || '', 'Content-Range': `bytes ${start}-${end}/${body.byteLength}`, 'Accept-Ranges': 'bytes' },
    });
  }
}

/** Pictures from anywhere: live, or the saved venue map. */
async function image(request) {
  const saved = await (await caches.open(IMAGES)).match(request.url, { ignoreVary: true });
  if (!saved) return fetch(request);
  const live = fetch(request);
  live.catch(() => undefined);
  try {
    const res = await Promise.race([live, new Promise((_, reject) => setTimeout(() => reject(new Error('Too slow')), PAGE_WAIT_MS))]);
    return res.status >= 500 ? saved : res;
  } catch {
    return saved;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (!VERSION || request.method !== 'GET') return;
  if (url.origin !== self.location.origin) {
    if (request.destination === 'image' && url.protocol.startsWith('http')) event.respondWith(image(request));
    return;
  }
  if (request.mode === 'navigate') event.respondWith(page(event));
  else if (url.pathname.startsWith('/_next/static/')) event.respondWith(builtFile(request));
  else if (/^\/[^/]+\.(mp3|svg|png|ico)$/.test(url.pathname)) event.respondWith(publicFile(request));
  else if (request.destination === 'image') event.respondWith(image(request));
});
