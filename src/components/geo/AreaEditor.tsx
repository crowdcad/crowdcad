'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@heroui/react';
import { Redo2, Trash2, Undo2, X } from '@/components/ui/icons';
import { usePolygonDraft } from '@/hooks/usePolygonDraft';
import { areaBounds } from '@/lib/geo/layers';
import { DEFAULT_BASEMAP_ID, validChoice } from '@/lib/geo/basemaps';
import { viewOfPlace, type PlaceResult } from '@/lib/geo/geocode';
import { PREF, usePref } from '@/lib/geo/prefs';
import type { LatLon, MapArea } from '@/lib/geo/types';
import AreaVertex, { areaDraftShapes, areaVertexPins, MIN_AREA_POINTS } from './AreaVertex';
import BasemapPicker from './BasemapPicker';
import BasemapView, { type BasemapViewRequest } from './BasemapView';
import HelpTip from './HelpTip';
import PlaceSearch from './PlaceSearch';
import TutorialTip from '@/components/ui/TutorialTip';
import FinishAreaButton from '@/components/venue-management/FinishAreaButton';

/**
 * Draws a venue layer's area of interest on the live map (P8, D64): the
 * Map step's alternative to an image. Click points around the area, then the
 * first point's open circle to complete it (AreaVertex). Only a completed
 * area is reported and saved with the venue. Ctrl+Z / Ctrl+Shift+Z undo and
 * redo, and clicking a point selects it for Delete (usePolygonDraft).
 */
export default function AreaEditor({
  area,
  onChange,
  heightClassName = 'h-[55vh] min-h-[320px]',
  tutorial = false,
  className,
  startQuery,
  startAt,
}: {
  area: MapArea | undefined;
  onChange: (area: MapArea | null) => void;
  /** The map's height; e.g. "min-h-0 flex-1" with a `className` of "h-full" to fill the parent. */
  heightClassName?: string;
  /** Lite's tutorial tips, one at a time: map format, then place, then the area. */
  tutorial?: boolean;
  className?: string;
  /** The venue's address: put in the search box, and searched on open when there is no area or `startAt` yet. */
  startQuery?: string;
  /** Where the address was found (picked in venue setup): the map opens there when there is no area yet. */
  startAt?: PlaceResult;
}) {
  const draft = usePolygonDraft<{ lat: number; lng: number }>({ points: area?.polygon ?? [], closed: (area?.polygon.length ?? 0) >= MIN_AREA_POINTS });
  const { points, closed, selected } = draft;
  const [basemapId, setBasemapId] = usePref<string>(PREF.alignBasemap, DEFAULT_BASEMAP_ID);
  const [view, setView] = useState<BasemapViewRequest | undefined>(() =>
    area && area.polygon.length >= 3 ? { key: 1, bounds: areaBounds(area) } : startAt ? { key: 1, ...viewOfPlace(startAt) } : undefined,
  );
  const hasStart = Boolean((area && area.polygon.length >= 3) || startAt);
  const centerRef = useRef<LatLon | undefined>(undefined);
  // Tutorial progress: a picked format or place moves past its tip (so does
  // placing points, for anyone who skips ahead). A tip hides while its
  // control has focus, so it doesn't cover the open menu or search results.
  const [formatPicked, setFormatPicked] = useState(false);
  const [placePicked, setPlacePicked] = useState(false);
  const [focused, setFocused] = useState<'format' | 'search' | null>(null);
  const tutorialStep = !tutorial || closed ? 0 : points.length > 0 || placePicked ? 3 : formatPicked ? 2 : 1;

  // Report every change (not the initial area).
  const changeRef = useRef(onChange);
  changeRef.current = onChange;
  const initial = useRef({ points, closed });
  useEffect(() => {
    if (points === initial.current.points && closed === initial.current.closed) return;
    changeRef.current(closed && points.length >= MIN_AREA_POINTS ? { polygon: points } : null);
  }, [points, closed]);

  const remaining = Math.max(0, MIN_AREA_POINTS - points.length);
  return (
    <div className={`flex flex-col gap-3 text-surface-light ${className ?? ''}`}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative" onFocusCapture={() => setFocused('format')} onBlurCapture={() => setFocused(null)}>
          <BasemapPicker
            value={validChoice(basemapId, DEFAULT_BASEMAP_ID)}
            onChange={(id) => {
              setBasemapId(id);
              setFormatPicked(true);
            }}
            omit={['none']}
          />
          {tutorialStep === 1 && focused !== 'format' && (
            <TutorialTip className="top-full mt-2 left-0 w-[240px]">
              Select your preferred map format.
            </TutorialTip>
          )}
        </div>
        <div className="relative flex-1" onFocusCapture={() => setFocused('search')} onBlurCapture={() => setFocused(null)}>
          <PlaceSearch
            near={() => centerRef.current}
            initialQuery={startQuery}
            autoGo={!hasStart}
            onPick={(r) => {
              setPlacePicked(true);
              setView((v) => ({ key: (v?.key ?? 0) + 1, ...viewOfPlace(r) }));
            }}
          />
          {tutorialStep === 2 && focused !== 'search' && (
            <TutorialTip className="top-full mt-2 left-0 w-[260px]">
              Enter the location you will be working from.
            </TutorialTip>
          )}
        </div>
      </div>
      {/* Status at the left and the undo/clear buttons at the right, on one line under the search box. */}
      <div className="relative flex flex-wrap items-center justify-between gap-2">
        <p className="inline-flex flex-wrap items-center gap-1 text-sm font-medium" role="status">
          {closed ? (
            `Area complete with ${points.length} points.`
          ) : points.length === 0 ? (
            'Click on the map to place the first point of the area you are working in.'
          ) : remaining > 0 ? (
            `Keep clicking around the area. ${remaining} more point${remaining === 1 ? '' : 's'} needed.`
          ) : (
            <>
              Click the open circle
              <span className="inline-flex px-0.5" aria-hidden>
                <AreaVertex color="#3eb1fd" first />
              </span>
              to complete the area.
            </>
          )}
          <HelpTip text="Find the place with the search box, then click points around the area your event covers, in order, and click the first point's open circle to complete it. Ctrl+Z undoes and Ctrl+Shift+Z redoes. Click a point to select it, then press Delete to remove it. The event's map is centered on this area, and you can place posts and draw zones anywhere on it." />
        </p>
        <div className="flex items-center gap-2">
          {selected !== null && (
            <Button size="sm" variant="flat" startContent={<X className="h-4 w-4" />} onPress={() => draft.remove()}>
              Delete point
            </Button>
          )}
          <Button size="sm" variant="flat" startContent={<Undo2 className="h-4 w-4" />} isDisabled={!draft.canUndo} onPress={draft.undo} title="Undo (Ctrl+Z)">
            Undo
          </Button>
          <Button size="sm" variant="flat" isIconOnly aria-label="Redo" isDisabled={!draft.canRedo} onPress={draft.redo} title="Redo (Ctrl+Shift+Z)">
            <Redo2 className="h-4 w-4" />
          </Button>
          {!closed && points.length >= MIN_AREA_POINTS && <FinishAreaButton onPress={draft.close} />}
          {closed && (
            <Button size="sm" variant="light" onPress={draft.reopen}>
              Reopen area
            </Button>
          )}
          <Button size="sm" variant="light" startContent={<Trash2 className="h-4 w-4" />} isDisabled={!points.length} onPress={draft.clear}>
            Clear
          </Button>
        </div>
        {tutorialStep === 3 && (
          <TutorialTip className="top-full mt-2 left-0 w-[280px]">
            Click around the area you will be working in to outline it, then click the first point to finish.
          </TutorialTip>
        )}
      </div>
      <BasemapView
        className={`rounded-lg border border-surface-liner ${heightClassName}`}
        basemapId={validChoice(basemapId, DEFAULT_BASEMAP_ID)}
        onMapClick={closed ? undefined : (p) => draft.add({ lat: p.lat, lng: p.lon })}
        cursor={closed ? 'grab' : 'crosshair'}
        shapes={areaDraftShapes('area', points, '#3eb1fd', closed, 0.15)}
        // Points stay shown once complete, so one can still be selected and removed.
        pins={areaVertexPins(points, '#3eb1fd', closed ? undefined : draft.close, { selected, onSelect: draft.select })}
        view={view}
        onCenterChange={(c) => (centerRef.current = c)}
      />
    </div>
  );
}
