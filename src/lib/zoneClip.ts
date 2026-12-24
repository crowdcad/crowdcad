/**
 * "Keep out of other zones" (drawing a zone): a new zone's shape is cut back so it never covers another zone,
 * its outline going around them instead. Works on either kind of vertex (percent-of-image x/y, or lat/lng on a
 * live map, treated as flat over a venue's few hundred meters).
 */
import { assert } from '@/lib/assert';
import polygonClipping, { type Polygon, type Ring } from 'polygon-clipping';

type XY = { x: number; y: number };

const ringOf = (pts: XY[]): Ring => pts.map((p) => [p.x, p.y] as [number, number]);

/** Shoelace area of a ring (absolute). */
function ringArea(ring: Ring): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i]!;
    const [x2, y2] = ring[(i + 1) % ring.length]!;
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}

/**
 * The part of `shape` outside every polygon in `others`, as one outline (the largest piece, when cutting leaves
 * several). `shape` back unchanged when it overlaps nothing; null when nothing of it is left (it lies inside
 * other zones). Any hole the cut would leave (another zone wholly inside the new one) can't be drawn as one
 * outline, so that zone stays covered.
 */
export function clipOutside(shape: XY[], others: XY[][]): XY[] | null {
  const valid = others.filter((o) => o.length >= 3);
  if (shape.length < 3 || valid.length === 0) return shape;
  const subject: Polygon = [ringOf(shape)];
  const result = polygonClipping.difference(subject, ...valid.map((o) => [ringOf(o)] as Polygon));
  if (result.length === 0) return null;
  const outers = result.map((poly) => poly[0]!).filter((ring) => ring.length >= 4);
  if (!outers.length) return null;
  const best = outers.reduce((a, b) => (ringArea(b) > ringArea(a) ? b : a));
  // polygon-clipping closes each ring by repeating its first vertex.
  const open = best.slice(0, -1);
  // Unchanged: hand back the original vertices (same order and values).
  if (open.length === shape.length && Math.abs(ringArea(best) - ringArea(ringOf(shape))) < 1e-12) return shape;
  assert(() => open.length >= 3 && open.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)), 'a cut zone is still an outline');
  return open.map(([x, y]) => ({ x, y }));
}

/** clipOutside for lat/lng outlines. */
export function clipOutsideCoords(shape: { lat: number; lng: number }[], others: { lat: number; lng: number }[][]): { lat: number; lng: number }[] | null {
  const toXY = (c: { lat: number; lng: number }) => ({ x: c.lng, y: c.lat });
  const out = clipOutside(shape.map(toXY), others.map((o) => o.map(toXY)));
  if (out === null) return null;
  return out.map((p) => ({ lat: p.y, lng: p.x }));
}

/** Whether to keep new zones out of others: remembered on this device. */
const PREF_KEY = 'ccad-zone-no-overlap';
export const readNoOverlapPref = () => typeof window !== 'undefined' && window.localStorage.getItem(PREF_KEY) === '1';
export const writeNoOverlapPref = (on: boolean) => {
  if (typeof window !== 'undefined') window.localStorage.setItem(PREF_KEY, on ? '1' : '0');
};
