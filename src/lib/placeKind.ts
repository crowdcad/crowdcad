/**
 * What kind of place a venue location is, from its name, the way equipment gets its icon from its name
 * (equipmentIcon.ts). The first match wins. A name that says nothing gives null.
 */
const KINDS = [
  ['restroom', 'Restrooms', /rest ?room|bath ?room|toilet|porta|\bwc\b|lavator/i],
  ['water', 'Water', /\bwater\b|hydrat|refill/i],
  ['food', 'Food', /\bfood|concession|vendor|\bbar\b|\bcaf[eé]|kitchen|catering/i],
  ['command', 'Command posts', /command|dispatch|control|\bhq\b|\beoc\b/i],
  ['parking', 'Parking', /parking|\blot\b|garage/i],
  ['info', 'Information', /\binfo|help ?desk|guest serv|lost (and|&) found/i],
  ['stage', 'Stages', /\bstage|\bpit\b/i],
  ['elevator', 'Elevators', /elevator|\blifts?\b/i],
  ['stairs', 'Stairs', /stair|\bramp|escalator/i],
  ['gate', 'Gates and entrances', /\bgate|entrance|\bentry|\bexit|\bdoors?\b/i],
] as const;

export type PlaceKind = (typeof KINDS)[number][0];

export function placeKindOf(name: string | undefined): PlaceKind | null {
  return (name && KINDS.find(([, , re]) => re.test(name))?.[0]) || null;
}

/** What the maps' "Show on map" can hide: the event's posts, its clinics, each kind of place, and the rest. */
export type PlaceGroup = PlaceKind | 'post' | 'clinic' | 'other';

export const PLACE_GROUPS: readonly PlaceGroup[] = ['post', 'clinic', ...KINDS.map(([kind]) => kind), 'other'];

export const PLACE_GROUP_LABELS: Record<PlaceGroup, string> = {
  post: 'Posts',
  clinic: 'Clinics',
  ...(Object.fromEntries(KINDS.map(([kind, label]) => [kind, label])) as Record<PlaceKind, string>),
  other: 'Other locations',
};

/** `posts`: the names of the event's posts, or null where nobody knows them. */
export function placeGroupOf(place: { name?: string; isClinic?: boolean }, posts: ReadonlySet<string> | null = null): PlaceGroup {
  if (place.isClinic) return 'clinic';
  if (posts?.has(place.name ?? '')) return 'post';
  return placeKindOf(place.name) ?? 'other';
}

/** The groups among these locations, in the menu's order. */
export function placeGroupsIn(places: readonly (string | { name?: string; isClinic?: boolean })[], posts: ReadonlySet<string> | null): PlaceGroup[] {
  const found = new Set(places.map((p) => placeGroupOf(typeof p === 'string' ? { name: p } : p, posts)));
  return PLACE_GROUPS.filter((g) => found.has(g));
}
