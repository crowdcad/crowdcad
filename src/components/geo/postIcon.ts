import type { PostPoint } from '@/app/types';
import { MAP_INK } from '@/lib/colorTokens';
import { extensions } from '@/extensions';
import { placeKindOf, type PlaceKind } from '@/lib/placeKind';

/** How a venue location is drawn (mapSymbol.tsx): a clinic, a location an extension pack marks medical, a post, a place its name gives away (a restroom), or with `posts` (EventPostNames) any other location that isn't one of them. */
export function postSymbol(
  post: Pick<PostPoint, 'isClinic'> & Partial<PostPoint>,
  isClinic = !!post.isClinic,
  posts: ReadonlySet<string> | null = null,
): { kind: 'post' | 'place' | 'spot' | 'clinic'; glyph: 'dot' | 'briefcase' | PlaceKind; fill: string } {
  if (isClinic) return { kind: 'clinic', glyph: 'dot', fill: MAP_INK.clinic };
  if (extensions.some((x) => x.postMarker?.(post as PostPoint) === 'medical')) return { kind: 'post', glyph: 'briefcase', fill: MAP_INK.place };
  const place = posts?.has(post.name ?? '') ? null : placeKindOf(post.name);
  if (place) return { kind: 'place', glyph: place, fill: MAP_INK.place };
  return { kind: posts && !posts.has(post.name ?? '') ? 'spot' : 'post', glyph: 'dot', fill: MAP_INK.place };
}
