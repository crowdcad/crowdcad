'use client';

import React from 'react';
import { Button, Checkbox, Popover, PopoverContent, PopoverTrigger } from '@heroui/react';
import { Layers } from '@/components/ui/icons';
import { hiddenPlaces, MAP_LAYER_KINDS, MAP_LAYER_LABELS, setLayerShown, setPlaceShown, type HiddenLayer } from '@/lib/mapLayers';
import { PLACE_GROUP_LABELS, type PlaceGroup } from '@/lib/placeKind';
import { useDispatchTerms } from '@/lib/dispatchVocabulary/context';

/**
 * The map's layers button (#136): checkboxes to show or hide zones,
 * locations (all, or by kind: posts, clinics, restrooms...), teams, supervisors and equipment. It sits on the map beside the
 * zoom buttons and takes their look: a round icon button on an image layer
 * (`zoom`, next to MapZoomControls), or a square MapLibre-style control on a
 * real-map layer (`maplibre`, beside MapLibre's own +/-).
 */
export default function MapLayersMenu({
  hidden,
  onChange,
  places = [],
  variant = 'zoom',
}: {
  hidden: readonly HiddenLayer[];
  onChange: (hidden: HiddenLayer[]) => void;
  /** The groups of locations on this map; with two or more, each gets its own checkbox. */
  places?: readonly PlaceGroup[];
  variant?: 'zoom' | 'maplibre';
}) {
  const { t } = useDispatchTerms();
  const off = hiddenPlaces(hidden);
  const placesOff = places.filter((g) => off.has(g)).length;
  const noneShown = MAP_LAYER_KINDS.every((k) => hidden.includes(k));
  return (
    <Popover placement="bottom-end">
      <PopoverTrigger>
        {variant === 'zoom' ? (
          <Button isIconOnly size="sm" radius="full" variant="flat" className="bg-surface-deepest/95" aria-label="Map layers" title="Map layers" data-testid="map-layers-button">
            <Layers className="h-4 w-4" />
          </Button>
        ) : (
          <button
            type="button"
            aria-label="Map layers"
            title="Map layers"
            data-testid="map-layers-button"
            className="flex h-[29px] w-[29px] items-center justify-center rounded-[4px] bg-white/[0.92] text-[#1f2328] shadow-[0_0_0_2px_rgba(0,0,0,0.1)] hover:bg-[#f2f2f2] dark:bg-[rgb(24_26_31/0.92)] dark:text-[#e6e8eb] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.12)] dark:hover:bg-[rgb(40_42_47/0.92)]"
          >
            <Layers className="h-4 w-4" />
          </button>
        )}
      </PopoverTrigger>
      <PopoverContent className="bg-surface-deepest border border-surface-liner p-3 text-surface-light">
        <div className="flex max-h-[min(70vh,560px)] min-w-[180px] flex-col gap-2 overflow-y-auto" data-testid="map-layers-menu">
          <p className="text-xs text-surface-faint">Show on map</p>
          {MAP_LAYER_KINDS.map((kind) => (
            <React.Fragment key={kind}>
              <Checkbox
                size="sm"
                isSelected={!hidden.includes(kind)}
                isIndeterminate={kind === 'posts' && placesOff > 0 && placesOff < places.length}
                onValueChange={(shown) => onChange(setLayerShown(hidden, kind, shown))}
                data-testid={`map-layer-${kind}`}
              >
                {t(MAP_LAYER_LABELS[kind])}
              </Checkbox>
              {kind === 'posts' && places.length > 1 && (
                <div role="group" aria-label={t(MAP_LAYER_LABELS.posts)} className="flex flex-col gap-1.5 pl-6">
                  {places.map((group) => (
                    <Checkbox
                      key={group}
                      size="sm"
                      isSelected={!off.has(group)}
                      onValueChange={(shown) => onChange(setPlaceShown(hidden, group, shown, places))}
                      data-testid={`map-place-${group}`}
                    >
                      {PLACE_GROUP_LABELS[group]}
                    </Checkbox>
                  ))}
                </div>
              )}
            </React.Fragment>
          ))}
          <div className="flex justify-between gap-2 pt-1">
            <Button size="sm" variant="light" onPress={() => onChange([])} isDisabled={!hidden.length}>
              Show all
            </Button>
            <Button size="sm" variant="light" onPress={() => onChange([...MAP_LAYER_KINDS])} isDisabled={noneShown}>
              Hide all
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
