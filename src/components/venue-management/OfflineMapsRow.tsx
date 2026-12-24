'use client';

import { Switch } from '@heroui/react';
import type { Layer } from '@/app/types';
import { SettingRow, TextAction } from '@/components/settings/blocks';
import { useOfflineMaps } from '@/hooks/useOfflineMaps';
import { formatBytes } from '@/lib/offline/boardStatus';

/**
 * Venue setup's offline maps switch. Turning it on saves the street maps around the venue on this computer, and
 * marks the venue, so boards on other computers offer to save them too: the map service wants each download started
 * by a person (src/lib/offline/maps.ts).
 */
export default function OfflineMapsRow({ enabled, onChange, layers, name }: { enabled: boolean; onChange: (enabled: boolean) => void; layers: Layer[]; name: string }) {
  const maps = useOfflineMaps(layers, name);
  const onMap = maps.status !== 'none';

  return (
    <SettingRow
      testId="offline-maps"
      label={
        <>
          Offline maps
          {onMap && !enabled && <span className="text-sm font-medium text-status-green">Recommended</span>}
        </>
      }
      hint={
        !onMap ? (
          'To save the street map, draw your venue’s area in the Map step, or line up its map image in Map alignment.'
        ) : (
          <>
            Keeps the streets around this venue on this computer, so the map works with no internet. Boards on other computers will offer to save them too.
            {enabled && (
              <span className="mt-1 flex flex-wrap items-center gap-x-4" role="status">
                {maps.status === 'saving' && <span className="text-surface-light">Saving{maps.progress?.total ? <span aria-hidden>{` ${maps.progress.done} of ${maps.progress.total}`}</span> : null}… You can keep working.</span>}
                {maps.status === 'saved' && <span className="text-status-green">Saved on this computer ({formatBytes(maps.area!.bytes)})</span>}
                {maps.status === 'unsaved' && <span className={maps.error ? 'text-status-red' : 'text-status-orange'}>{maps.error ?? 'Not saved on this computer yet.'}</span>}
                {maps.status === 'unsaved' && <TextAction onClick={maps.save}>{maps.error ? 'Try again' : 'Save'}</TextAction>}
                {maps.status === 'saved' && <TextAction onClick={maps.save}>Update</TextAction>}
              </span>
            )}
          </>
        )
      }
    >
      <Switch
        aria-label="Offline maps"
        isSelected={enabled}
        isDisabled={!onMap && !enabled}
        onValueChange={(on) => {
          onChange(on);
          if (on && maps.status === 'unsaved') maps.save();
          if (!on && onMap) maps.remove();
        }}
      />
    </SettingRow>
  );
}
