'use client';

import { useState } from 'react';

/**
 * A list beside a map points things out on it, as the dispatch map does for a search: hovering a row selects its
 * item on the map (it grows and the arrow points at it), and clicking keeps it selected until another is clicked
 * or the same one is clicked again.
 */
export function useMapFocus() {
  const [hovered, setHovered] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  return {
    /** The name selected on the map, if any. */
    name: hovered ?? picked,
    /** Props for a row naming `name`. */
    rowProps: (name: string) => ({
      onMouseEnter: () => setHovered(name),
      onMouseLeave: () => setHovered((cur) => (cur === name ? null : cur)),
      onClick: () => setPicked((cur) => (cur === name ? null : name)),
      'data-map-focus': picked === name ? 'picked' : undefined,
    }),
    isPicked: (name: string) => picked === name,
  };
}
