import type { useMapFocus } from '@/hooks/useMapFocus';
import React from 'react';
import { Button, Checkbox, Input, ScrollShadow, Select, SelectItem, Tooltip } from '@heroui/react';
import { Check, Plus, Trash2 } from '@/components/ui/icons';
import type { Event, Post, Venue, EventEquipment } from '@/app/types';
import { randomId } from '@/lib/utils';
import { equipmentHolderUnit, setupEquipmentHolder } from '@/lib/equipmentCustody';
import EquipmentTeamSelect from './EquipmentTeamSelect';
import TutorialTip from '@/components/ui/TutorialTip';
import { isStandardPost } from '@/lib/standardPosts';
import { SettingsBlock, Segmented, TextAction } from '@/components/settings/blocks';
import { SMALL_FIELD_CLASSNAMES } from '@/components/ui/fieldClassNames';

type FlattenedPost = {
  post: Post;
  layerName: string;
};

type Props = {
  hasVenue: boolean;
  postsEnabled: boolean;
  setPostsEnabled: (value: boolean) => void;
  flattenedPosts: FlattenedPost[];
  allPosts: Post[];
  getPostName: (post: Post) => string;
  eventData: Partial<Event> & { venue: Venue; eventEquipment: EventEquipment[] };
  setEventData: React.Dispatch<React.SetStateAction<Partial<Event> & { venue: Venue; eventEquipment: EventEquipment[] }>>;
  lastSelectedPostIndex: number | null;
  setLastSelectedPostIndex: React.Dispatch<React.SetStateAction<number | null>>;
  selectClassNames: {
    label: string;
    input: string;
    inputWrapper: string;
  };
  /** A tutorial callout under the post picker (Lite mode). */
  postsHint?: string;
  /** Points a row's location or equipment out on the map beside the list (useMapFocus). */
  rowFocus?: ReturnType<typeof useMapFocus>;
};

/**
 * The posts step's list: every location as a checkbox row (standard posts marked), with All / Standard only /
 * None on the heading line and On / Off for posts as a whole. Shift-click ticks a run of rows.
 */
export function PostsSelectionSection({
  hasVenue,
  postsEnabled,
  setPostsEnabled,
  flattenedPosts,
  allPosts,
  getPostName,
  eventData,
  setEventData,
  lastSelectedPostIndex,
  setLastSelectedPostIndex,
  postsHint,
  rowFocus,
}: Props) {
  if (!hasVenue) return null;

  const standard = allPosts.filter(isStandardPost);
  const selected = new Set((eventData.eventPosts || []).map((p) => getPostName(p)));
  const setSelected = (names: Set<string>) =>
    setEventData((prev) => ({
      ...prev,
      // Kept in the venue's own order.
      eventPosts: allPosts.filter((p) => names.has(getPostName(p))),
    }));

  const toggle = (idx: number, shift: boolean) => {
    const next = new Set(selected);
    const name = getPostName(flattenedPosts[idx].post);
    if (shift && lastSelectedPostIndex !== null) {
      const [from, to] = [Math.min(lastSelectedPostIndex, idx), Math.max(lastSelectedPostIndex, idx)];
      flattenedPosts.slice(from, to + 1).forEach((fp) => next.add(getPostName(fp.post)));
    } else if (next.has(name)) next.delete(name);
    else next.add(name);
    setSelected(next);
    setLastSelectedPostIndex(idx);
  };

  return (
    <div className="flex min-h-0 flex-col">
      <SettingsBlock
        title="Posts"
        action={
          <Segmented
            label="Enable Posts"
            value={postsEnabled ? 'on' : 'off'}
            options={[
              { value: 'off', label: 'Off' },
              { value: 'on', label: 'On' },
            ]}
            onChange={(v) => setPostsEnabled(v === 'on')}
          />
        }
        description="Teams rotate through these locations on the times beside them. Anyone can still be sent anywhere."
      />
      <div className={`relative mt-3 flex min-h-0 flex-col ${!postsEnabled ? 'pointer-events-none opacity-40' : ''}`} aria-disabled={!postsEnabled}>
        <div className="flex items-baseline justify-between pb-1">
          <span className="text-xs font-semibold uppercase tracking-wider text-surface-faint" data-testid="event-post-count">
            Which posts · {selected.size} of {flattenedPosts.length}
          </span>
          <span className="flex gap-4">
            <TextAction onClick={() => setSelected(new Set(allPosts.map(getPostName)))} disabled={!postsEnabled}>
              All
            </TextAction>
            {standard.length > 0 && (
              <TextAction onClick={() => setSelected(new Set(standard.map(getPostName)))} disabled={!postsEnabled} data-testid="event-post-set-standard">
                Standard only
              </TextAction>
            )}
            <TextAction className="!text-surface-faint hover:!text-surface-light" onClick={() => setSelected(new Set())} disabled={!postsEnabled}>
              None
            </TextAction>
          </span>
        </div>
        {postsHint && postsEnabled && allPosts.length > 0 && <TutorialTip className="left-0 top-6">{postsHint}</TutorialTip>}
        <ul className="min-h-0 overflow-y-auto" aria-label="Posts for this event">
          {flattenedPosts.map(({ post, layerName }, idx) => {
            const name = getPostName(post);
            const on = selected.has(name);
            const focus = rowFocus?.rowProps(name);
            return (
              <li
                key={`${layerName}-${name}-${idx}`}
                onMouseEnter={focus?.onMouseEnter}
                onMouseLeave={focus?.onMouseLeave}
                className={`flex h-10 items-center gap-3 border-b border-surface-liner/60 px-1 ${rowFocus?.isPicked(name) ? 'bg-accent/10' : ''}`}
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={(e) => toggle(idx, e.shiftKey)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left text-sm text-surface-light focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
                >
                  <span className={`flex h-4 w-4 shrink-0 items-center justify-center border ${on ? 'border-accent bg-accent text-surface-deepest' : 'border-surface-faint/70'}`} aria-hidden>
                    {on && <Check className="h-3 w-3" />}
                  </span>
                  <span className="truncate">{name}</span>
                </button>
                <span className={`shrink-0 text-xs font-semibold uppercase tracking-wider ${isStandardPost(post) ? 'text-accent' : 'text-surface-faint'}`}>
                  {isStandardPost(post) ? 'Standard post' : layerName}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

export function EquipmentSelectionSection({
  hasVenue,
  eventData,
  setEventData,
  selectClassNames,
  allPosts,
  getPostName,
  vehicleNames = [],
  rowFocus,
}: Pick<Props, 'hasVenue' | 'eventData' | 'setEventData' | 'selectClassNames' | 'allPosts' | 'getPostName' | 'rowFocus'> & {
  /** The event's vehicles, while vehicles are on: equipment can live on one. */
  vehicleNames?: string[];
}) {
  const [newEquipName, setNewEquipName] = React.useState('');
  const locationNames = Array.from(new Set([...allPosts.map(getPostName), ...vehicleNames]));

  const venueEquipmentIds = new Set((eventData.venue?.equipment || []).map((e) => e.id));
  const customEquipment = eventData.eventEquipment.filter((e) => !venueEquipmentIds.has(e.id));

  const addCustomEquipment = () => {
    const name = newEquipName.trim();
    if (!name) return;
    setEventData((prev) => ({
      ...prev,
      eventEquipment: [
        ...prev.eventEquipment,
        { id: randomId(), name, status: 'Available', defaultLocation: undefined },
      ],
    }));
    setNewEquipName('');
  };

  const removeCustomEquipment = (id: string) => {
    setEventData((prev) => ({
      ...prev,
      eventEquipment: prev.eventEquipment.filter((e) => e.id !== id),
    }));
  };

  const units = [...(eventData.staff || []).map((s) => s.team), ...(eventData.supervisor || []).map((s) => s.team)];
  // Starts the event with a team holding it (or back at its default location), as on the board.
  const setHolder = (name: string, unit: string) =>
    setEventData((prev) => {
      const next = setupEquipmentHolder({ ...prev, staff: prev.staff || [], supervisor: prev.supervisor || [] }, name, unit, Date.now());
      return { ...prev, ...next };
    });
  const teamSelect = (equip: EventEquipment) => (
    <EquipmentTeamSelect itemName={equip.name} units={units} value={equipmentHolderUnit(equip)} onChange={(unit) => setHolder(equip.name, unit)} classNames={selectClassNames} />
  );

  const setCustomEquipmentLocation = (id: string, locName: string) => {
    setEventData((prev) => ({
      ...prev,
      eventEquipment: prev.eventEquipment.map((e) => (e.id === id ? { ...e, defaultLocation: locName } : e)),
    }));
  };

  const venueEquipment = eventData.venue?.equipment || [];
  const selectedIds = new Set(eventData.eventEquipment.map((e) => e.id));
  const allSelected = venueEquipment.length > 0 && venueEquipment.every((e) => selectedIds.has(e.id));
  // Picking venue equipment inherits the venue's own default location, adjustable per event.
  const setVenueSelected = (items: typeof venueEquipment, checked: boolean) =>
    setEventData((prev) => {
      const ids = new Set(items.map((e) => e.id));
      const kept = prev.eventEquipment.filter((e) => !ids.has(e.id));
      const had = new Set(prev.eventEquipment.map((e) => e.id));
      return { ...prev, eventEquipment: checked ? [...prev.eventEquipment, ...items.filter((e) => !had.has(e.id)).map((e) => ({ ...e, defaultLocation: e.location }))] : kept };
    });

  const locationSelect = (equip: EventEquipment) => (
    <Select
      aria-label={`Default location for ${equip.name}`}
      variant="flat"
      color="default"
      placeholder="Default Location"
      selectedKeys={equip.defaultLocation ? [equip.defaultLocation] : []}
      onSelectionChange={(keys) => setCustomEquipmentLocation(equip.id, Array.from(keys)[0] as string)}
      classNames={{ ...selectClassNames, base: 'w-44' }}
      size="sm"
    >
      {locationNames.map((name) => (
        <SelectItem key={name}>{name}</SelectItem>
      ))}
    </Select>
  );

  const cell = 'px-2 py-1.5';
  // Location and Team shrink to their selects; Equipment takes the rest of the width.
  const fit = 'w-px whitespace-nowrap';
  return (
    <div className="flex-1 min-h-0 pb-3 flex flex-col">
      {hasVenue && (
        // The add box sits under the scrolling table (not inside it), so the scroll shadow never covers it.
        <div className="flex-1 min-h-0 flex flex-col border border-surface-liner">
        <ScrollShadow className="flex-1 min-h-0" hideScrollBar style={{ overflow: 'auto' }}>
          <table className="w-full border-collapse text-left text-sm" data-testid="event-equipment-table">
            <thead className="sticky top-0 z-10 bg-surface-deep text-xs uppercase tracking-wider text-surface-faint">
              <tr>
                <th className="w-10 px-3 py-2">
                  {venueEquipment.length > 0 && (
                    <Checkbox
                      aria-label="Select all equipment"
                      size="sm"
                      isSelected={allSelected}
                      isIndeterminate={!allSelected && venueEquipment.some((e) => selectedIds.has(e.id))}
                      classNames={{ wrapper: 'after:bg-accent' }}
                      onValueChange={(checked) => setVenueSelected(venueEquipment, checked)}
                    />
                  )}
                </th>
                <th className="px-2 py-2 font-semibold">Equipment</th>
                <th className={`${fit} px-2 py-2 font-semibold`}>Default Location</th>
                {units.length > 0 && <th className={`${fit} px-2 py-2 font-semibold`}>Team</th>}
                <th className="w-8 py-2 pl-0 pr-2" />
              </tr>
            </thead>
            <tbody>
              {venueEquipment.map((equip) => {
                const selected = eventData.eventEquipment.find((e) => e.id === equip.id);
                return (
                  <tr key={equip.id} {...rowFocus?.rowProps(equip.name)} className={`border-t border-surface-liner ${selected ? '' : 'text-surface-faint'} ${rowFocus?.isPicked(equip.name) ? 'bg-accent/10' : ''}`} data-testid={`event-equipment-row-${equip.name}`}>
                    <td className={cell}>
                      <Checkbox aria-label={`Use ${equip.name}`} size="sm" isSelected={!!selected} classNames={{ wrapper: 'after:bg-accent' }} onValueChange={(checked) => setVenueSelected([equip], checked)} />
                    </td>
                    <td className={`${cell} font-medium`}>{equip.name}</td>
                    <td className={`${cell} ${fit}`}>{selected && locationSelect(selected)}</td>
                    {units.length > 0 && <td className={`${cell} ${fit}`}>{selected && teamSelect(selected)}</td>}
                    <td className="py-1.5 pl-0 pr-2" />
                  </tr>
                );
              })}
              {customEquipment.map((equip) => (
                <tr key={equip.id} {...rowFocus?.rowProps(equip.name)} className={`border-t border-surface-liner ${rowFocus?.isPicked(equip.name) ? 'bg-accent/10' : ''}`} data-testid={`event-equipment-row-${equip.name}`}>
                  <td className={cell} />
                  <td className={`${cell} font-medium`}>
                    {equip.name}
                    <Tooltip content="Event only. Add this equipment in the venue builder to make it permanent." placement="top">
                      <span className="ml-0.5 cursor-help text-accent" aria-label="Event only">
                        *
                      </span>
                    </Tooltip>
                  </td>
                  <td className={`${cell} ${fit}`}>{locationSelect(equip)}</td>
                  {units.length > 0 && <td className={`${cell} ${fit}`}>{teamSelect(equip)}</td>}
                  <td className="py-1.5 pl-0 pr-2">
                    <button type="button" onClick={() => removeCustomEquipment(equip.id)} className="p-1 bg-transparent" aria-label={`Remove ${equip.name}`}>
                      <Trash2 className="h-4 w-4 text-status-red" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollShadow>
                  <div className="flex flex-none items-center gap-2 border-t border-surface-liner bg-surface-deep py-1.5 pl-2">
                    <Input
                      placeholder="Add equipment for this event"
                      aria-label="Add equipment for this event"
                      value={newEquipName}
                      onValueChange={setNewEquipName}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addCustomEquipment();
                        }
                      }}
                      variant="flat"
                      size="sm"
                      className="flex-1"
                      classNames={SMALL_FIELD_CLASSNAMES}
                    />
                    <Button isIconOnly size="sm" onPress={addCustomEquipment} aria-label="Add equipment" className="mr-2 h-8 w-8 min-w-8 flex-none bg-accent p-0 text-surface-light hover:bg-accent/90" isDisabled={!newEquipName.trim()}>
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
        </div>
      )}
    </div>
  );
}
