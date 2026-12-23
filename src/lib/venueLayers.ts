import type { Venue } from '@/app/types';
import { randomId } from '@/lib/utils';

/** A venue in the layered format; one saved before layers (posts and mapUrl on the venue itself) gets a single layer. */
export const withLayers = (venue: Venue): Venue =>
  venue.layers ? venue : { ...venue, layers: [{ id: randomId(), name: 'Main Floor', posts: venue.posts || [], mapUrl: venue.mapUrl }] };
