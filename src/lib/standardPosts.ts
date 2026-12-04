import type { Post, Venue } from '@/app/types';

/**
 * Standard posts: the venue's locations marked as where teams are usually posted (`PostPoint.standard`), as
 * opposed to every other location (gates, landmarks, clinics) teams can still be sent to. A new event at the
 * venue starts with them selected as its posts.
 */

export const postName = (post: Post): string => (typeof post === 'string' ? post : post.name);

export function isStandardPost(post: Post): boolean {
  return typeof post !== 'string' && !!post.standard;
}

/** Marks or unmarks a location as a standard post; a bare name becomes a point (with no position) to carry it. */
export function withStandard(post: Post, standard: boolean): Post {
  const point = typeof post === 'string' ? { name: post, x: null, y: null } : post;
  if (standard) return { ...point, standard: true };
  const rest = { ...point };
  delete rest.standard;
  return rest;
}

/** The venue's standard posts, across its layers (or its older flat list). */
export function venueStandardPosts(venue: Pick<Venue, 'layers' | 'posts'> | null | undefined): Post[] {
  const all = venue?.layers?.length ? venue.layers.flatMap((l) => l.posts || []) : venue?.posts ?? [];
  return all.filter(isStandardPost);
}

/** Whether `selected` is exactly the venue's standard set (by name, in any order). */
export function isStandardSelection(selected: readonly Post[], standard: readonly Post[]): boolean {
  if (standard.length === 0 || selected.length !== standard.length) return false;
  const names = new Set(selected.map(postName));
  return standard.every((p) => names.has(postName(p)));
}
