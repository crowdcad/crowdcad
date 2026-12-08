'use client';

import React from 'react';
import { MapSymbol } from '@/components/geo/mapSymbol';
import { postSymbol } from '@/components/geo/postIcon';
import { MAP_INK } from '@/lib/colorTokens';
import { MARKER_ENLARGE, MarkerCard, MarkerCardTitle } from '@/components/modals/event/venuemapmodal';

// The location pin on venue setup's image map (Locations step), which can be
// dragged and renamed there. It looks and moves like the dispatch map's own
// location marker (PostMarker): the same symbol, the same grow on hover,
// the same card with its name, and the same arrow when it is selected (a row
// in the Locations list hovered or clicked).
export interface VenueMapMarkerProps {
  x: number; // percent, left edge of the map image
  y: number; // percent, top edge of the map image
  name?: string;
  isClinic?: boolean;
  isHover?: boolean;
  /** Picked in the list beside the map: the dispatch map's arrow points at it. */
  isSelected?: boolean;
  isPending?: boolean;
  isDragging?: boolean;
  /** Ambient zoom level of the map this marker sits on. The pin counter-scales against it so it stays a constant on-screen size instead of growing/shrinking as the map zooms. Defaults to 1 (no ambient zoom). */
  scale?: number;
  showTooltip?: boolean;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  onMouseDown?: (e: React.MouseEvent<HTMLDivElement>) => void;
  onClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
}

export default function VenueMapMarker({
  x,
  y,
  name,
  isClinic,
  isHover,
  isSelected,
  isPending,
  isDragging,
  scale = 1,
  showTooltip = true,
  onMouseEnter,
  onMouseLeave,
  onMouseDown,
  onClick,
}: VenueMapMarkerProps) {
  const grown = !!(isPending || isHover || isDragging || isSelected);
  const { kind, glyph } = postSymbol({ name: name ?? '', x, y, isClinic }, isClinic);

  return (
    <div style={{ left: `${x}%`, top: `${y}%`, zIndex: grown ? 30 : 10 }} className="absolute">
      <div
        // The symbol's box is centered on its tip, so the pin grows upward from the spot it marks.
        style={{ transform: `translate(-50%, -50%) scale(${(grown ? MARKER_ENLARGE : 1) / scale})`, transition: 'transform 0.15s ease-out', pointerEvents: 'none' }}
        className={`relative ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        onMouseDown={onMouseDown}
        onClick={onClick}
      >
        {isPending && (
          <span
            className="absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 animate-ping rounded-circle"
            style={{ backgroundColor: 'hsl(var(--map-marker) / 0.6)' }}
          />
        )}
        <MapSymbol kind={kind} fill={MAP_INK.place} glyph={glyph} searched={isSelected && !isPending} title={name} />
        {showTooltip && (isHover || isSelected) && !isPending && !isDragging && name && (
          <MarkerCard grown={grown}>
            <MarkerCardTitle>{name}</MarkerCardTitle>
            {kind === 'clinic' ? 'Clinic' : 'Location'}
          </MarkerCard>
        )}
      </div>
    </div>
  );
}
