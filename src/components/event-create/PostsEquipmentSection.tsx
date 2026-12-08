import type { useMapFocus } from '@/hooks/useMapFocus';
import React from 'react';
import { Button, Checkbox, Chip, Input, ScrollShadow, Select, SelectItem, Tooltip } from '@heroui/react';
import { CircleHelp, Plus, Trash2 } from '@/components/ui/icons';
import type { Event, Post, Venue, EventEquipment } from '@/app/types';
import { randomId } from '@/lib/utils';
import { equipmentHolderUnit, setupEquipmentHolder } from '@/lib/equipmentCustody';
import EquipmentTeamSelect from './EquipmentTeamSelect';
import TutorialTip from '@/components/ui/TutorialTip';
import { isStandardPost, isStandardSelection } from '@/lib/standardPosts';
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

/** Standard posts (the venue's default set) or a hand-picked set, when the venue has standard posts. */
function PostSetChoice({ allPosts, selected, onStandard, onChoose }: { allPosts: Post[]; selected: Post[]; onStandard: (posts: Post[]) => void; onChoose: () => void }) {
  const standard = allPosts.filter(isStandardPost);
  if (standard.length === 0) return null;
  const usingStandard = isStandardSelection(selected, standard);
  const option = (on: boolean) => `h-9 flex-1 border px-3 text-sm font-semibold ${on ? 'border-accent bg-accent/20 text-surface-light' : 'border-surface-liner text-surface-faint hover:text-surface-light'}`;
  return (
    <div className="flex gap-0" role="radiogroup" aria-label="Which posts" data-testid="event-post-set">
      <button type="button" role="radio" aria-checked={usingStandard} className={option(usingStandard)} onClick={() => onStandard(standard)} data-testid="event-post-set-standard">
        Standard posts ({standard.length})
      </button>
      <button type="button" role="radio" aria-checked={!usingStandard} className={`${option(!usingStandard)} -ml-px`} onClick={onChoose} data-testid="event-post-set-choose">
        Choose posts
      </button>
    </div>
  );
}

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
  selectClassNames,
  postsHint,
  rowFocus,
}: Props) {
  if (!hasVenue) return null;

  return (
    <>
      <div className="flex-shrink-0 pb-3 pt-0.5 flex items-center justify-between">
        <h3 className="text-surface-light font-semibold text-xl inline-flex items-center gap-1.5">
          Posts
          <Tooltip content="Which locations get auto-generated posting assignments on the repost schedule below. Teams can still be manually assigned to any location regardless of this selection." placement="top">
            <CircleHelp className="w-3.5 h-3.5 text-surface-faint" />
          </Tooltip>
        </h3>
        <Checkbox
          isSelected={postsEnabled}
          onValueChange={setPostsEnabled}
          size="sm"
          classNames={{ wrapper: 'after:bg-accent' }}
        >
          <span className="text-sm text-surface-light">Enable Posts</span>
        </Checkbox>
      </div>

      <div className="space-y-3">
        <div className={`space-y-3 ${!postsEnabled ? 'opacity-40 pointer-events-none' : ''}`}>
          <PostSetChoice
            allPosts={allPosts}
            selected={eventData.eventPosts || []}
            onStandard={(posts) => setEventData((prev) => ({ ...prev, eventPosts: posts }))}
            // Choosing starts from the standard set, which the picker below then changes.
            onChoose={() => setEventData((prev) => ({ ...prev, eventPosts: (prev.eventPosts || []).length ? prev.eventPosts : allPosts.filter(isStandardPost) }))}
          />
          <div className="relative flex items-end gap-2">
            <div className="flex-1 min-w-0">
              <Select
                label="Select Posts"
                labelPlacement="outside"
                variant="flat"
                color="default"
                placeholder="Choose posts for this event"
                selectionMode="multiple"
                selectedKeys={new Set((eventData.eventPosts || []).map((post) => getPostName(post)))}
                isDisabled={!postsEnabled}
                classNames={selectClassNames}
                size="lg"
                disabledKeys={[]}
              >
                {flattenedPosts.map(({ post, layerName }, idx) => {
              const postName = getPostName(post);
              return (
                <SelectItem
                  key={postName}
                  textValue={postName}
                  onClick={(e: React.MouseEvent) => {
                    const me = e as React.MouseEvent;
                    me.preventDefault();
                    me.stopPropagation();

                    if (me.shiftKey && lastSelectedPostIndex !== null) {
                      const start = Math.min(lastSelectedPostIndex, idx);
                      const end = Math.max(lastSelectedPostIndex, idx);
                      const namesInRange = flattenedPosts.slice(start, end + 1).map((fp) => getPostName(fp.post));
                      const uniqueNames = Array.from(new Set([...(eventData.eventPosts || []).map((p) => getPostName(p)), ...namesInRange]));
                      const newPosts = uniqueNames
                        .map((name) => allPosts.find((p) => getPostName(p) === name))
                        .filter((postValue): postValue is Post => Boolean(postValue));
                      setEventData((prev) => ({ ...prev, eventPosts: newPosts }));
                      setLastSelectedPostIndex(idx);
                      return;
                    }

                    const selectedSet = new Set((eventData.eventPosts || []).map((p) => getPostName(p)));

                    if (me.ctrlKey || me.metaKey) {
                      if (selectedSet.has(postName)) selectedSet.delete(postName);
                      else selectedSet.add(postName);
                      const newPosts = Array.from(selectedSet)
                        .map((name) => allPosts.find((p) => getPostName(p) === name))
                        .filter((postValue): postValue is Post => Boolean(postValue));
                      setEventData((prev) => ({ ...prev, eventPosts: newPosts }));
                      setLastSelectedPostIndex(idx);
                      return;
                    }

                    if (selectedSet.has(postName)) selectedSet.delete(postName);
                    else selectedSet.add(postName);
                    const newPosts = Array.from(selectedSet)
                      .map((name) => allPosts.find((p) => getPostName(p) === name))
                      .filter((postValue): postValue is Post => Boolean(postValue));
                    setEventData((prev) => ({ ...prev, eventPosts: newPosts }));
                    setLastSelectedPostIndex(idx);
                  }}
                >
                  {layerName ? `${postName} (${layerName})` : postName}
                </SelectItem>
              );
            })}
              </Select>
            </div>
            <Button
              size="lg"
              variant="flat"
              isDisabled={!postsEnabled || allPosts.length === 0}
              onPress={() => setEventData((prev) => ({ ...prev, eventPosts: allPosts }))}
              className="flex-shrink-0"
            >
              Enable All
            </Button>
            {postsHint && postsEnabled && allPosts.length > 0 && <TutorialTip className="top-full mt-2 left-0">{postsHint}</TutorialTip>}
          </div>

          {(eventData.eventPosts || []).length > 0 && (
            <div className="flex flex-wrap gap-2">
              {(eventData.eventPosts || []).map((post, idx) => {
                const postName = getPostName(post);
                return (
                  <Chip
                    key={idx}
                    {...rowFocus?.rowProps(postName)}
                    onClose={() => {
                      setEventData((prev) => ({
                        ...prev,
                        eventPosts: (prev.eventPosts || []).filter((_, i) => i !== idx),
                      }));
                    }}
                    variant="flat"
                    className={`cursor-pointer bg-accent/20 text-accent ${rowFocus?.isPicked(postName) ? 'ring-1 ring-accent' : ''}`}
                  >
                    {postName}
                  </Chip>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </>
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
