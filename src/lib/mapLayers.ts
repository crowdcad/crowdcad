/**
 * What the dispatch Map tab shows (#136). Each viewer can hide kinds of
 * markers; it changes only what they see, never event data, and is kept in
 * this browser (src/lib/geo/prefs.ts).
 */

import { PLACE_GROUPS, type PlaceGroup } from './placeKind';

export const MAP_LAYER_KINDS = ['zones', 'posts', 'calls', 'teams', 'supervisors', 'equipment'] as const;
export type MapLayerKind = (typeof MAP_LAYER_KINDS)[number];
/** One group of locations (posts, clinics, restrooms...); 'posts' hides them all. */
export type PlaceLayer = `place:${PlaceGroup}`;
export type HiddenLayer = MapLayerKind | PlaceLayer;

export const placeLayer = (group: PlaceGroup): PlaceLayer => `place:${group}`;
const ALL: readonly HiddenLayer[] = [...MAP_LAYER_KINDS, ...PLACE_GROUPS.map(placeLayer)];

export const MAP_LAYER_LABELS: Record<MapLayerKind, string> = {
  zones: 'Zones',
  posts: 'Locations',
  calls: 'Calls',
  teams: 'Teams',
  supervisors: 'Supervisors',
  equipment: 'Equipment',
};

/** Keeps only known kinds, once each (a stored value may be from an older or newer version). */
export function cleanHidden(value: unknown): HiddenLayer[] {
  if (!Array.isArray(value)) return [];
  return ALL.filter((k) => value.includes(k));
}

/** The groups of locations that are hidden. */
export function hiddenPlaces(hidden: readonly HiddenLayer[]): ReadonlySet<PlaceGroup> {
  return new Set(PLACE_GROUPS.filter((g) => hidden.includes('posts') || hidden.includes(placeLayer(g))));
}

/** `hidden` with one group of locations shown or hidden. `present`: the groups this map has. */
export function setPlaceShown(hidden: readonly HiddenLayer[], group: PlaceGroup, shown: boolean, present: readonly PlaceGroup[]): HiddenLayer[] {
  const off = new Set(present.filter((g) => hiddenPlaces(hidden).has(g)));
  if (shown) off.delete(group);
  else off.add(group);
  const all = off.size === present.length;
  const others = hidden.filter((k) => k !== 'posts' && !present.some((g) => k === placeLayer(g)));
  return ALL.filter((k) => others.includes(k) || (all ? k === 'posts' : [...off].some((g) => k === placeLayer(g))));
}

/** `hidden` with `kind` shown or hidden. All locations go together. */
export function setLayerShown(hidden: readonly HiddenLayer[], kind: MapLayerKind, shown: boolean): HiddenLayer[] {
  const out = new Set(kind === 'posts' ? hidden.filter((k) => !k.startsWith('place:')) : hidden);
  if (shown) out.delete(kind);
  else out.add(kind);
  return ALL.filter((k) => out.has(k));
}
