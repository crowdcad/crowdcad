import { describe, expect, it } from 'vitest';
import { clipOutside, clipOutsideCoords } from './zoneClip';

const square = (x0: number, y0: number, s: number) => [
  { x: x0, y: y0 },
  { x: x0 + s, y: y0 },
  { x: x0 + s, y: y0 + s },
  { x: x0, y: y0 + s },
];
const area = (pts: { x: number; y: number }[]) => Math.abs(pts.reduce((sum, p, i) => sum + p.x * pts[(i + 1) % pts.length]!.y - pts[(i + 1) % pts.length]!.x * p.y, 0)) / 2;

describe('clipOutside', () => {
  it('leaves a shape that overlaps nothing as it is', () => {
    const s = square(0, 0, 10);
    expect(clipOutside(s, [square(20, 20, 5)])).toBe(s);
    expect(clipOutside(s, [])).toBe(s);
  });

  it('cuts the shape back around a zone it covers part of', () => {
    const out = clipOutside(square(0, 0, 10), [square(5, 0, 10)])!;
    expect(area(out)).toBeCloseTo(50);
    expect(out.every((p) => p.x <= 5)).toBe(true);
  });

  it('is null when the shape lies inside other zones', () => {
    expect(clipOutside(square(2, 2, 2), [square(0, 0, 10)])).toBeNull();
  });

  it('works on lat/lng outlines', () => {
    const c = (lat: number, lng: number) => ({ lat, lng });
    const out = clipOutsideCoords([c(0, 0), c(0, 2), c(2, 2), c(2, 0)], [[c(0, 1), c(0, 3), c(2, 3), c(2, 1)]])!;
    expect(out.every((p) => p.lng <= 1 + 1e-9)).toBe(true);
  });
});
