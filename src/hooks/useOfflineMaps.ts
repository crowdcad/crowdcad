'use client';
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type { Layer } from '@/app/types';
import { venueBounds } from '@/lib/offline/mapArea';
import { areaId, canSaveMaps, getMapsState, removeMaps, savedAreaFor, saveMaps, subscribeMaps } from '@/lib/offline/maps';
import type { SavedArea } from '@/lib/offline/mapStore';

const EMPTY = getMapsState();

export interface OfflineMaps {
  /** `none`: the venue isn't on the real map, or this site has no maps that can be saved. */
  status: 'none' | 'loading' | 'unsaved' | 'saving' | 'saved';
  area?: SavedArea;
  progress?: { done: number; total: number };
  error?: string;
  save: () => void;
  remove: () => void;
}

/** A venue's street maps on this computer (src/lib/offline/maps.ts). */
export function useOfflineMaps(layers: Layer[] | undefined, name: string): OfflineMaps {
  const { areas, download, error } = useSyncExternalStore(subscribeMaps, getMapsState, () => EMPTY);
  const bounds = useMemo(() => venueBounds(layers), [layers]);
  const id = bounds && areaId(bounds);
  const save = useCallback(() => bounds && void saveMaps(bounds, name), [bounds, name]);
  const remove = useCallback(() => bounds && void removeMaps(bounds), [bounds]);
  const area = bounds ? savedAreaFor(areas, bounds) : undefined;
  const saving = !!download && download.id === id;
  return {
    status: !bounds || !canSaveMaps() ? 'none' : saving ? 'saving' : area ? 'saved' : areas ? 'unsaved' : 'loading',
    area,
    progress: saving ? download : undefined,
    error: error && error.id === id ? error.message : undefined,
    save,
    remove,
  };
}
