import type { AddProtocolAction } from 'maplibre-gl';
import { BASEMAPS } from '@/lib/geo/basemaps';
import { covers, tilesFor, withMargin, type Bounds } from './mapArea';
import { fileKey, hasFiles, listAreas, putArea, readFile, removeAreas, writeFile, type SavedArea } from './mapStore';

/**
 * Street maps kept on this computer, so a venue's map works with no internet.
 *
 * OpenFreeMap allows it within limits (https://openfreemap.org/tos/, "Offline Downloads", checked 2026-12-23): a
 * person starts each download, at most 3,000 squares and 50 MB, 4 requests at once. So saving only ever runs from a
 * button. A deployment's own basemaps (NEXT_PUBLIC_TAK_BASEMAPS) aren't saved: their license may not allow it.
 */
const HOST = 'https://tiles.openfreemap.org/';
const MAX_BYTES = 50_000_000;
const PARALLEL = 4;
/** Latin, Greek and Cyrillic letters, and punctuation. The browser draws Chinese, Japanese and Korean itself. */
const GLYPH_RANGES = ['0-255', '256-511', '512-767', '768-1023', '1024-1279', '8192-8447'];

const STYLES = BASEMAPS.flatMap((b) => (typeof b.style === 'string' && b.style.startsWith(HOST) ? [b.style] : []));
export const canSaveMaps = (): boolean => STYLES.length > 0 && typeof indexedDB !== 'undefined';

export interface MapsState {
  /** Null until read. */
  areas: SavedArea[] | null;
  download: { id: string; done: number; total: number } | null;
  error: { id: string; message: string } | null;
}

let state: MapsState = { areas: null, download: null, error: null };
const listeners = new Set<() => void>();
function set(next: Partial<MapsState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

let loading: Promise<void> | null = null;
/** Reads which areas are saved, once. */
export function loadAreas(): Promise<void> {
  loading ??= listAreas().then(
    (areas) => set({ areas }),
    // Blocked storage (private mode): nothing is saved.
    () => set({ areas: [] }),
  );
  return loading;
}

export const getMapsState = (): MapsState => state;
export function subscribeMaps(listener: () => void): () => void {
  listeners.add(listener);
  void loadAreas();
  return () => {
    listeners.delete(listener);
  };
}

/** Names an area by where it is, so setting a venue up before it has an id, and events at it later, agree. */
export const areaId = (b: Bounds): string => b.map((n) => n.toFixed(4)).join(',');
export const savedAreaFor = (areas: SavedArea[] | null, venue: Bounds): SavedArea | undefined => areas?.find((a) => covers(a.box, venue));

/** Whether the saved maps cover this point. A square missing further out is then no reason to call the map unavailable. */
export const isSavedAt = ({ lng, lat }: { lng: number; lat: number }): boolean => !!savedAreaFor(state.areas, [lng, lat, lng, lat]);

interface StyleJson {
  sources?: Record<string, { type?: string; url?: string; tiles?: string[]; maxzoom?: number }>;
  layers?: { source?: string; layout?: Record<string, unknown> }[];
  glyphs?: string;
  sprite?: string;
}

/** Every font stack a style's labels use: arrays of names, possibly inside expressions. */
function fontStacks(style: StyleJson): Set<string> {
  const stacks = new Set<string>();
  const walk = (v: unknown) => {
    if (!Array.isArray(v)) return;
    if (v.length && v.every((x) => typeof x === 'string' && /^[A-Z]/.test(x))) stacks.add(v.join(','));
    else v.forEach(walk);
  };
  for (const layer of style.layers ?? []) walk(layer.layout?.['text-font']);
  return stacks;
}

const json = (data: ArrayBuffer) => JSON.parse(new TextDecoder().decode(data)) as unknown;

/**
 * Saves the street maps around a venue. Carries on when the page that started it is left, but not over a reload.
 * One at a time; what went wrong ends up in the state.
 */
export async function saveMaps(venue: Bounds, name: string): Promise<void> {
  if (state.download) return;
  const id = areaId(venue);
  const box = withMargin(venue);
  set({ download: { id, done: 0, total: 0 }, error: null });
  try {
    const tiles = tilesFor(box);
    if (!tiles) throw new Error('This venue covers too large an area to save.');
    // Asks the browser not to clear them when the disk fills up. It may say no.
    void navigator.storage?.persist?.().catch(() => false);

    const files = new Set<string>();
    let bytes = 0;
    let downloaded = 0;
    const get = async (url: string): Promise<ArrayBuffer> => {
      const { data, size } = await download(url);
      bytes += data.byteLength;
      downloaded += size;
      if (downloaded > MAX_BYTES) throw new Error('The maps here are too large to save.');
      await writeFile(url, data);
      files.add(fileKey(url));
      return data;
    };

    const queue = new Set<string>();
    const indexes = new Map<string, { tiles?: string[]; maxzoom?: number }>();
    for (const url of STYLES) {
      const style = json(await get(url)) as StyleJson;
      const used = new Set(style.layers?.map((l) => l.source));
      for (const [key, source] of Object.entries(style.sources ?? {})) {
        if (!used.has(key)) continue;
        let index: { tiles?: string[]; maxzoom?: number } = source;
        if (source.url) {
          if (!indexes.has(source.url)) indexes.set(source.url, json(await get(source.url)) as { tiles?: string[] });
          index = indexes.get(source.url)!;
        }
        const template = index.tiles?.[0];
        if (!template) continue;
        for (const [z, x, y] of tiles) {
          if (z <= (index.maxzoom ?? 14)) queue.add(template.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)));
        }
      }
      if (style.sprite) for (const end of ['.json', '.png', '@2x.json', '@2x.png']) queue.add(style.sprite + end);
      if (style.glyphs) {
        for (const stack of fontStacks(style)) {
          for (const range of GLYPH_RANGES) queue.add(style.glyphs.replace('{fontstack}', encodeURIComponent(stack)).replace('{range}', range));
        }
      }
    }

    const urls = [...queue];
    const total = urls.length;
    let done = 0;
    let failed = false;
    const worker = async () => {
      for (let url = urls.shift(); url && !failed; url = urls.shift()) {
        try {
          await get(url);
        } catch (error) {
          failed = true;
          throw error;
        }
        set({ download: { id, done: ++done, total } });
      }
    };
    // All of them settle before anything is cleaned up, so nothing is written after.
    const results = await Promise.allSettled(Array.from({ length: PARALLEL }, worker));
    const bad = results.find((r) => r.status === 'rejected');
    if (bad) throw bad.reason;

    // Another tab's clean-up may have taken some of them meanwhile.
    if (!(await hasFiles(files))) throw new Error('Saving was interrupted.');
    await putArea({ id, name, box, savedAt: Date.now(), bytes, files: [...files] });
    set({ areas: await listAreas(), download: null });
  } catch (error) {
    // Leaves no half map behind. A copy saved earlier keeps its files.
    await removeAreas([]).catch(() => undefined);
    const full = error instanceof DOMException && error.name === 'QuotaExceededError';
    const unreachable = error instanceof TypeError;
    const message = full ? "This browser's storage is full." : unreachable ? 'The map server could not be reached.' : error instanceof Error ? error.message : 'Saving failed.';
    set({ download: null, error: { id, message } });
  }
}

/** Removes what's saved for a venue from this computer. */
export async function removeMaps(venue: Bounds): Promise<void> {
  const ids = (await listAreas()).filter((a) => covers(a.box, venue)).map((a) => a.id);
  await removeAreas(ids);
  set({ areas: await listAreas(), error: null });
}

/** `size`: what crossed the network, which is less than the data when it came compressed. */
async function download(url: string): Promise<{ data: ArrayBuffer; size: number }> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.arrayBuffer();
        return { data, size: Number(res.headers.get('content-length')) || data.byteLength };
      }
      // Nothing there: open sea, or a font without those letters.
      if (res.status === 404) return { data: new ArrayBuffer(0), size: 0 };
      if (attempt === 3 || res.status < 500) throw new Error(`The map server refused (${res.status}).`);
    } catch (error) {
      if (attempt === 3 || !(error instanceof TypeError)) throw error;
    }
    await new Promise((r) => setTimeout(r, attempt * 1000));
  }
}

const SCHEME = 'ccadmap';
/** With a saved copy at hand, how long to wait for the live one. */
const WAIT_MS = 4000;
/** After a failure, saved copies are used straight away for this long. */
const DOWN_MS = 30_000;
let downUntil = 0;

/** MapLibre's `transformRequest`: map files go through `loadMapFile` once some are saved. */
export const mapRequest = (url: string): { url: string } =>
  url.startsWith(HOST) && state.areas?.length ? { url: url.replace(/^https/, SCHEME) } : { url };

/** Reads a map file live, or the saved one when the server can't be reached. */
export const loadMapFile: AddProtocolAction = async (params, controller) => {
  const url = params.url.replace(SCHEME, 'https');
  const answer = (data: ArrayBuffer) => ({ data: params.type === 'json' ? (json(data) as object) : data });
  const saved = await readFile(url).catch(() => undefined);
  const down = navigator.onLine === false || Date.now() < downUntil;
  if (saved && down) return answer(saved);
  const slow = new AbortController();
  const timer = saved ? setTimeout(() => slow.abort(), WAIT_MS) : undefined;
  const stop = () => slow.abort();
  controller.signal.addEventListener('abort', stop);
  try {
    const res = await fetch(url, { signal: slow.signal });
    if (!res.ok) throw new Error(`${res.status} for ${url}`);
    return answer(await res.arrayBuffer());
  } catch (error) {
    // The map moved on and doesn't want it any more: that says nothing about the connection.
    if (controller.signal.aborted) throw error;
    if (saved) {
      downUntil = Date.now() + DOWN_MS;
      return answer(saved);
    }
    // Letters that weren't saved are left out; an error here would drop every label on the square.
    if (url.includes('/fonts/')) return { data: new ArrayBuffer(0) };
    throw error;
  } finally {
    clearTimeout(timer);
    controller.signal.removeEventListener('abort', stop);
  }
};

/** Set up once, when MapLibre loads (src/components/geo/BasemapView.tsx). */
export async function installSavedMaps(ml: { addProtocol: (scheme: string, load: AddProtocolAction) => void }): Promise<void> {
  ml.addProtocol(SCHEME, loadMapFile);
  await loadAreas();
}
