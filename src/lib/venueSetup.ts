import type { Layer, Venue } from '@/app/types';
import { layerArea } from '@/lib/geo/layers';

/**
 * The setup steps a saved venue has done: the ones looked at when it was saved, plus any that hold something.
 * Venues saved before `setupSteps` existed only have the second kind.
 */
export function venueStepsDone(venue: Partial<Venue> & { layers?: Layer[] }): string[] {
  const layers = venue.layers ?? [];
  const images = layers.filter((l) => l.mapUrl);
  const holds: Record<string, boolean> = {
    basics: !!venue.name?.trim(),
    map: images.length > 0 || !!venue.mapUrl || layers.some((l) => !!layerArea(l)),
    align: images.length > 0 && images.every((l) => !!l.alignment),
    locations: (venue.posts?.length ?? 0) > 0 || layers.some((l) => l.posts.length > 0 || (l.zones?.length ?? 0) > 0),
    equipment: (venue.equipment?.length ?? 0) > 0,
    vehicles: !!venue.vehiclesEnabled,
    // A venue can only be saved from Review, or from an edit of one that was.
    review: true,
  };
  return [...new Set([...(venue.setupSteps ?? []), ...Object.keys(holds).filter((id) => holds[id])])];
}
