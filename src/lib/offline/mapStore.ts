import type { Bounds } from './mapArea';

/**
 * Street map files saved in this browser, in IndexedDB rather than the service worker's cache: that needs https, and
 * a local server on plain HTTP is where saved maps matter most. Nothing here is about an event or a patient.
 */
export interface SavedArea {
  id: string;
  name: string;
  /** What it covers, margin included. */
  box: Bounds;
  savedAt: number;
  bytes: number;
  /** The files it needs. Areas near each other share some. */
  files: string[];
}

const DB_NAME = 'ccad-maps';
const FILES = 'files';
const AREAS = 'areas';

const asPromise = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Browser storage failed.'));
  });

const finished = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    // A full disk ends the transaction, after the requests themselves went through.
    tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('Browser storage failed.'));
  });

let opening: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  if (!opening) {
    opening = (async () => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(FILES);
        request.result.createObjectStore(AREAS, { keyPath: 'id' });
      };
      const db = await asPromise(request);
      db.onclose = () => (opening = null);
      return db;
    })();
    opening.catch(() => (opening = null));
  }
  return opening;
}

/**
 * The name a file is kept under. OpenFreeMap's map squares carry the build they came from, which changes about
 * weekly; without it, a square saved last month still answers for this week's address. MapLibre asks for font names
 * with plain spaces, so encoded and plain addresses count as the same.
 */
export const fileKey = (url: string): string => decodeURIComponent(url).replace(/^\w+:\/\//, '').replace(/\/planet\/[^/]+\//, '/planet/');

export async function readFile(url: string): Promise<ArrayBuffer | undefined> {
  const db = await open();
  return asPromise(db.transaction(FILES).objectStore(FILES).get(fileKey(url)) as IDBRequest<ArrayBuffer | undefined>);
}

export async function writeFile(url: string, data: ArrayBuffer): Promise<void> {
  const tx = (await open()).transaction(FILES, 'readwrite');
  tx.objectStore(FILES).put(data, fileKey(url));
  await finished(tx);
}

export async function hasFiles(keys: Set<string>): Promise<boolean> {
  const kept = new Set((await asPromise((await open()).transaction(FILES).objectStore(FILES).getAllKeys())).map(String));
  return [...keys].every((k) => kept.has(k));
}

export async function listAreas(): Promise<SavedArea[]> {
  return asPromise((await open()).transaction(AREAS).objectStore(AREAS).getAll() as IDBRequest<SavedArea[]>);
}

export async function putArea(area: SavedArea): Promise<void> {
  const tx = (await open()).transaction(AREAS, 'readwrite');
  tx.objectStore(AREAS).put(area);
  await finished(tx);
}

/** Forgets areas, and every file no remaining area needs (an unfinished download's included). */
export async function removeAreas(ids: string[]): Promise<void> {
  const tx = (await open()).transaction([AREAS, FILES], 'readwrite');
  const areas = tx.objectStore(AREAS);
  for (const id of ids) areas.delete(id);
  const left = (await asPromise(areas.getAll() as IDBRequest<SavedArea[]>)).flatMap((a) => a.files);
  const needed = new Set(left);
  const files = tx.objectStore(FILES);
  for (const key of await asPromise(files.getAllKeys())) if (!needed.has(String(key))) files.delete(key);
  await finished(tx);
}
