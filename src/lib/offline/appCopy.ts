import { withTimeout } from './connection';

/**
 * Keeps a copy of the app and one page in this browser (public/sw.js), so the page opens with no connection.
 * Browsers only allow it on https or localhost, and the development server's files change too often to keep.
 */
export type AppCopy = 'saving' | 'saved' | 'unsupported' | 'failed';

const supported = () => process.env.NODE_ENV === 'production' && typeof navigator !== 'undefined' && 'serviceWorker' in navigator;

/** Settles once `worker` has saved its files (installed), or given up. */
function installed(worker: ServiceWorker): Promise<boolean> {
  const done = () => (worker.state === 'installing' ? null : worker.state !== 'redundant');
  return new Promise((resolve) => {
    const check = () => {
      const result = done();
      if (result !== null) resolve(result);
    };
    worker.addEventListener('statechange', check);
    check();
  });
}

const isSaved = async (path: string) => !!(await (await caches.open('ccad-pages')).match(path, { ignoreSearch: true, ignoreVary: true }));

export async function keepAppCopy(path: string): Promise<AppCopy> {
  if (!supported()) return 'unsupported';
  try {
    const res = await fetch('/offline/files', { cache: 'no-store' });
    if (!res.ok) throw new Error(`No list of files (${res.status}).`);
    const { version } = (await res.json()) as { version: string };
    const reg = await navigator.serviceWorker.register(`/sw.js?v=${version}`, { scope: '/' });
    const worker = reg.installing ?? reg.waiting ?? reg.active;
    if (!worker || !(await installed(worker))) return 'failed';
    return (await ask(worker, { type: 'save-page', path }, 30_000)) ? 'saved' : 'failed';
  } catch {
    // No connection: an earlier visit may have saved it.
    return (await isSaved(path).catch(() => false)) ? 'saved' : 'failed';
  }
}

function ask(worker: ServiceWorker, message: Record<string, unknown>, ms: number): Promise<boolean> {
  const answer = new Promise<boolean>((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = (e: MessageEvent<{ ok: boolean }>) => resolve(e.data.ok);
    worker.postMessage(message, [channel.port2]);
  });
  return withTimeout(answer, ms);
}

/** Keeps a venue's map images (public/sw.js), once `keepAppCopy` has set the app's copy up. */
export async function keepImages(urls: string[]): Promise<boolean> {
  if (!supported()) return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const worker = reg?.waiting ?? reg?.active;
    return !!worker && (await ask(worker, { type: 'save-images', urls }, 60_000));
  } catch {
    return false;
  }
}

/** Forgets every saved venue image. */
export async function forgetImages(): Promise<void> {
  if (typeof caches !== 'undefined') await caches.delete('ccad-images');
}

export interface StorageState {
  usedBytes: number;
  quotaBytes: number;
  /** The browser won't clear this site's data by itself when the disk fills up. */
  persisted: boolean;
}

export async function storageState(): Promise<StorageState | null> {
  try {
    const [{ usage = 0, quota = 0 }, persisted] = await Promise.all([navigator.storage.estimate(), navigator.storage.persisted()]);
    return { usedBytes: usage, quotaBytes: quota, persisted };
  } catch {
    // Not on a plain-HTTP address.
    return null;
  }
}
