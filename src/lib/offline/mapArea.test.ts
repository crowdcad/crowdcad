import { describe, expect, it } from 'vitest';
import type { Layer } from '@/app/types';
import { covers, tilesFor, venueBounds, withMargin, type Bounds } from './mapArea';
import { fileKey } from './mapStore';

const PARK: Bounds = [-122.49, 37.767, -122.48, 37.772];
const has = (tiles: number[][], t: number[]) => tiles.some((x) => x.join() === t.join());

describe('saved map areas', () => {
  it('finds the venue from its drawn areas, and nothing for a plain image', () => {
    const area = { polygon: [{ lat: 37.767, lng: -122.49 }, { lat: 37.772, lng: -122.48 }, { lat: 37.77, lng: -122.485 }] };
    expect(venueBounds([{ id: 'a', name: 'A', posts: [], area } as unknown as Layer])).toEqual(PARK);
    expect(venueBounds([{ id: 'b', name: 'B', posts: [], mapUrl: 'x.png' }])).toBeNull();
    expect(venueBounds(undefined)).toBeNull();
  });
  it('covers the venue and its surroundings, well under the map service limit', () => {
    const box = withMargin(PARK);
    expect(covers(box, PARK)).toBe(true);
    const tiles = tilesFor(box)!;
    expect(has(tiles, [0, 0, 0])).toBe(true);
    expect(has(tiles, [14, 2617, 6333])).toBe(true);
    expect(new Set(tiles.map((t) => t.join())).size).toBe(tiles.length);
    expect(tiles.length).toBeLessThan(400);
  });
  it('wraps at the date line and refuses a huge area', () => {
    const tiles = tilesFor(withMargin([179.99, -17, 179.999, -16.99]))!;
    expect(tiles.every(([z, x, y]) => x! >= 0 && x! < 2 ** z! && y! >= 0 && y! < 2 ** z!)).toBe(true);
    expect(has(tiles, [14, 0, 8974])).toBe(true);
    expect(tilesFor([-125, 32, -114, 42])).toBeNull();
  });
  it('finds saved lettering whether or not the spaces are encoded', () => {
    expect(fileKey('https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf')).toBe(fileKey('ccadmap://tiles.openfreemap.org/fonts/Noto Sans Regular/0-255.pbf'));
  });
  it('finds a saved square under a later build of the map', () => {
    expect(fileKey('https://tiles.openfreemap.org/planet/20261220_080001_pt/14/1/2.pbf')).toBe(fileKey('ccadmap://tiles.openfreemap.org/planet/20270103_080001_pt/14/1/2.pbf'));
  });
});
