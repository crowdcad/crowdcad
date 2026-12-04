'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { Layer, Venue } from '@/app/types';
import { VenueMapWithPosts } from '@/components/modals/event/venuemapmodal';
import MapZoomControls from '@/components/ui/map-zoom-controls';
import { useZoomPan } from '@/hooks/useZoomPan';
import { MAP_CHECKER_BG } from '@/lib/mapStyles';
import { isGeoLayer } from '@/lib/geo/layers';
import { venueVehicles } from '@/lib/vehicles';
import { geoEquipmentPins } from '@/components/dispatch/geoPins';

const GeoLayerMap = dynamic(() => import('@/components/geo/GeoLayerMap'), { ssr: false });

/** The venue's map layers; a venue from before layers has one, made from its own map and posts. */
export function venueLayers(venue: Venue): Layer[] {
  if (venue.layers?.length) return venue.layers;
  return [{ id: 'default', name: 'Map', mapUrl: venue.mapUrl, posts: venue.posts ?? [] }];
}

export type MapPick = { kind: 'post'; layer: number; name: string } | { kind: 'equipment'; name: string };

/**
 * The venue's map as the venue editor shows it (locations, areas and equipment), read-only, beside the venues
 * page's Locations and Equipment lists. Clicking a location or piece of equipment picks it; picking a row in
 * the list shows it here.
 */
export default function VenuePreviewMap({
  venue,
  picked,
  onPick,
}: {
  venue: Venue;
  picked: MapPick | null;
  onPick: (pick: MapPick) => void;
}) {
  const layers = useMemo(() => venueLayers(venue), [venue]);
  const [layerIdx, setLayerIdx] = useState(0);
  const view = useZoomPan({ minScale: 0.5, maxScale: 3 });
  const imgRef = useRef<HTMLImageElement | null>(null);
  const vehicles = venueVehicles(venue);

  // Another venue starts on its first layer; a picked location shows its own layer.
  useEffect(() => setLayerIdx(0), [venue.id]);
  useEffect(() => {
    if (picked?.kind === 'post' && picked.layer !== layerIdx && picked.layer < layers.length) setLayerIdx(picked.layer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked]);

  const layer = layers[Math.min(layerIdx, layers.length - 1)];
  const selectedPostName = picked?.kind === 'post' && picked.layer === layerIdx ? picked.name : null;
  const selectedEquipmentName = picked?.kind === 'equipment' ? picked.name : null;
  const pickPost = (name: string) => onPick({ kind: 'post', layer: layerIdx, name });

  let map: React.ReactNode;
  if (layer && isGeoLayer(layer)) {
    map = (
      <GeoLayerMap
        className="absolute inset-0"
        layer={layer}
        selectedPostName={selectedPostName}
        onPostClick={(idx) => {
          const post = layer.posts[idx];
          if (post && typeof post !== 'string') pickPost(post.name);
        }}
        extraPins={geoEquipmentPins(layer, venue.equipment ?? [], vehicles)}
      />
    );
  } else if (layer?.mapUrl) {
    map = (
      <div className="absolute inset-0" style={MAP_CHECKER_BG}>
        <VenueMapWithPosts
          layers={layers}
          currentLayer={layerIdx}
          staff={[]}
          equipment={venue.equipment ?? []}
          vehicles={vehicles}
          teamTimers={{}}
          scale={view.scale}
          position={view.position}
          isPanning={view.isPanning}
          onMouseDown={view.handleMouseDown}
          onMouseMove={view.handleMouseMove}
          onMouseUp={view.handleMouseUp}
          onWheel={view.handleWheel}
          onTouchStart={view.handleTouchStart}
          onTouchMove={view.handleTouchMove}
          onTouchEnd={view.handleTouchEnd}
          imgRef={imgRef}
          imageRadiusClassName="rounded-none"
          selectedPostName={selectedPostName}
          selectedEquipmentName={selectedEquipmentName}
          onSelectPost={pickPost}
          onOpenEquipment={(name) => onPick({ kind: 'equipment', name })}
        />
        <MapZoomControls
          onZoomIn={() => view.zoomIn(0.25)}
          onZoomOut={() => view.zoomOut(0.25)}
          onReset={view.resetZoom}
          buttonClassName="bg-surface-deepest/90 backdrop-blur"
          resetButtonClassName="bg-surface-deepest/90 backdrop-blur"
        />
      </div>
    );
  } else {
    map = <p className="absolute inset-0 flex items-center justify-center text-sm text-surface-faint">No map for this layer. Add one with Edit.</p>;
  }

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="venue-preview-map">
      <div className="relative min-h-0 flex-1 overflow-hidden">{map}</div>
      {layers.length > 1 && (
        <div className="flex flex-none flex-wrap gap-x-4 gap-y-1 border-t border-surface-liner px-3 py-2" role="group" aria-label="Map layer">
          {layers.map((l, i) => (
            <button
              key={l.id}
              type="button"
              aria-pressed={i === layerIdx}
              onClick={() => setLayerIdx(i)}
              className={`text-xs font-semibold uppercase tracking-wider transition-colors ${i === layerIdx ? 'text-surface-light underline decoration-accent decoration-2 underline-offset-4' : 'text-surface-faint hover:text-surface-light'}`}
            >
              {l.name || `Layer ${i + 1}`}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
