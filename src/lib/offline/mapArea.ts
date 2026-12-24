import type { Layer } from '@/app/types';
import { percentToLatLon } from '@/lib/geo/affine';
import { areaBounds, layerAlignment, layerArea } from '@/lib/geo/layers';

/** Which part of the world a venue's saved street maps cover (src/lib/offline/maps.ts). */

/** [west, south, east, north] */
export type Bounds = [number, number, number, number];
export type Tile = [z: number, x: number, y: number];

/** Closer zooms are drawn from these. */
export const MAX_ZOOM = 14;
/** From here in, one more square is saved on every side. Further out a square is far larger than any venue's area, and heavy. */
const RING_FROM_ZOOM = 8;
/** Saved around the venue on every side. */
const MARGIN_KM = 4;
/** OpenFreeMap allows 3,000 squares a download (https://openfreemap.org/tos/); a venue needs a few hundred at most. */
const MAX_TILES = 1500;
const KM_PER_DEG = 111.195;

/** The venue's extent on the real map: aligned images, drawn areas and placed locations. Null when it has none. */
export function venueBounds(layers: Layer[] | undefined): Bounds | null {
  let box: Bounds | null = null;
  const add = (w: number, s: number, e: number, n: number) => {
    if (![w, s, e, n].every(Number.isFinite)) return;
    box = box ? [Math.min(box[0], w), Math.min(box[1], s), Math.max(box[2], e), Math.max(box[3], n)] : [w, s, e, n];
  };
  for (const layer of layers ?? []) {
    const area = layerArea(layer);
    const alignment = layerAlignment(layer);
    if (area) add(...areaBounds(area));
    if (alignment) {
      for (const [x, y] of [[0, 0], [100, 0], [100, 100], [0, 100]] as const) {
        const p = percentToLatLon(alignment, x, y);
        add(p.lon, p.lat, p.lon, p.lat);
      }
    }
  }
  return box;
}

/** The venue plus the margin saved around it. */
export function withMargin([w, s, e, n]: Bounds, km = MARGIN_KM): Bounds {
  const dLat = km / KM_PER_DEG;
  const dLon = dLat / Math.max(0.05, Math.cos((((s + n) / 2) * Math.PI) / 180));
  return [w - dLon, Math.max(-85, s - dLat), e + dLon, Math.min(85, n + dLat)];
}

export const covers = (outer: Bounds, inner: Bounds): boolean => outer[0] <= inner[0] && outer[1] <= inner[1] && outer[2] >= inner[2] && outer[3] >= inner[3];

/**
 * The map squares for an area, zoom 0 to `maxZoom`, with a ring around them so zooming out a little doesn't run
 * off the saved map. Null when the area is too big to save.
 */
export function tilesFor([w, s, e, n]: Bounds, maxZoom = MAX_ZOOM): Tile[] | null {
  const tiles: Tile[] = [];
  for (let z = 0; z <= maxZoom; z++) {
    const size = 2 ** z;
    const ring = z >= RING_FROM_ZOOM ? 1 : 0;
    const col = (lon: number) => Math.floor(((lon + 180) / 360) * size);
    const row = (lat: number) => {
      const r = (lat * Math.PI) / 180;
      return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * size);
    };
    const cols = new Set<number>();
    for (let x = col(w) - ring; x <= col(e) + ring && cols.size <= MAX_TILES; x++) cols.add(((x % size) + size) % size);
    const [top, bottom] = [Math.max(0, row(n) - ring), Math.min(size - 1, row(s) + ring)];
    if (tiles.length + cols.size * (bottom - top + 1) > MAX_TILES) return null;
    for (const x of cols) for (let y = top; y <= bottom; y++) tiles.push([z, x, y]);
  }
  return tiles;
}
