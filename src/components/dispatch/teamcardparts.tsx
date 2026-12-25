'use client';

// Building blocks shared by TeamCard (normal) and TeamCardCondensed. The two
// cards only differ in layout — status/location controls, the actions menu,
// the map button, member formatting and the activity log all live here so a
// fix in one can't silently miss the other.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Dropdown, DropdownTrigger, DropdownMenu, DropdownItem,
  Select, SelectItem, Autocomplete, AutocompleteItem, Button, Tooltip,
} from '@heroui/react';
import { MapPin, MoreVertical, Radio } from '@/components/ui/icons';
import type { Clinic, Event, Staff } from '@/app/types';
import TrackingTextEntry from '@/components/dispatch/trackingtextentry';
import { deriveTeamVisualStatus, getStatusColor } from '@/lib/statusColors';
import StatusLabel from './statuslabel';
import EquipmentTypeIcon, { getEquipmentStatusMenuLabel, getEquipmentStatusWord, isEquipmentIconStatus } from './equipmenttypeicon';
import { equipmentOfUnit, fleetOf, heldBy } from '@/lib/equipmentCustody';
import { teamStatusMode, teamStatusOptions } from '@/lib/teamStatusChange';
import { useDispatchTerms } from '@/lib/dispatchVocabulary/context';
import { getEventClinics } from '@/lib/clinics';
import { useDispatchExtras } from '@/extensions/dispatch';
import type { StatusDetail } from '@/extensions/types';
import { getEquipmentIconType, sortByIconOrder, type EquipmentIconType } from '@/lib/equipmentIcon';
import { logToText, sortedLog, textToLog } from '@/lib/logText';
import { teamPostSlots } from '@/lib/postingTimes';
import { staticSelectorButtonProps } from '@/lib/heroStatic';
import { hhmmOf } from '@/lib/clock';

export type TeamCardProps = {
  staff: Staff;
  event: Event;
  sinceMs?: number;
  /** `detail` is what the status needed picked: the clinic for Transporting, or an extension's detail (e.g. a zone). */
  onStatusChange: (staff: Staff, newStatus: string, detail?: string) => void;
  onLocationChange: (staff: Staff, newLocation: string) => void;
  onEdit?: (staff: Staff) => void;
  onDelete?: (teamName: string) => void;
  onRefreshPost?: (teamName: string) => void;
  updateEvent: (updates: Partial<Event>) => Promise<void>;
  /** Opens the Add Call modal pre-filled with this team/supervisor as the assigned team. */
  onNewCall?: (teamName: string) => void;
  /** Whether the venue has a map uploaded — gates the "view on map" button. */
  hasVenueMap?: boolean;
  onViewOnMap?: (teamName: string) => void;
  /** Whether this team's current location is an actual pin on the map — the button still shows, but disabled, when it's a free-text/non-post value like Roaming or an unrecognized location. */
  canLocateOnMap?: boolean;
  /** Location comes from live tracking (a connected TAK device) and can't be edited (D66). */
  locationTracked?: boolean;
  /** Edits this team's post for one posting time; when given, the card lists the team's posts (TAK events with a schedule, D66). */
  onPostAssignment?: (time: string, post: string, team: string) => void;
};

const stopPropagation = (e: React.SyntheticEvent) => e.stopPropagation();

export type TeamStatusModel = {
  statusOptions: string[];
  teamEquipmentNames: string;
  teamEquipmentIconType: EquipmentIconType | null;
  statusTone: ReturnType<typeof getStatusColor>;
  clinics: Clinic[];
};

/** Which statuses a team can move to right now, plus the display bits derived alongside. */
export function useTeamStatusModel(staff: Staff, event: Event): TeamStatusModel {
  // An extension can replace a free unit's menu (e.g. MCI statuses); a unit on a call or an equipment run keeps its own options.
  const extras = useDispatchExtras();
  // The same list a field login's phone offers (teamStatusOptions).
  const statusOptions = teamStatusOptions(staff, event, extras.statusOptions(staff));
  const mode = teamStatusMode(staff, event);
  const isOnEq = mode === 'equipment';
  const isReturning = mode === 'returning';

  // Equipment this team/supervisor is actually running — same icon
  // convention as the call tracker's team chip (see equipmenttypeicon.tsx).
  const teamEquipment = isOnEq || isReturning
    ? equipmentOfUnit(fleetOf(event), event, staff.team)
    : [];

  return {
    statusOptions,
    teamEquipmentNames: teamEquipment.map(eq => eq.name).join(', '),
    teamEquipmentIconType: teamEquipment[0] ? getEquipmentIconType(teamEquipment[0].name) : null,
    statusTone: getStatusColor(deriveTeamVisualStatus(staff.status, event, staff.team)),
    clinics: getEventClinics(event.clinics),
  };
}

/**
 * Equipment the unit has in hand (it is the holder), e.g. a care team left
 * with a wheelchair, or a unit still carrying something on another call:
 * one icon per piece, beside the unit's name, with the names as a tooltip.
 */
export function TeamCarrying({ staff, event }: { staff: Staff; event: Event }) {
  const { t } = useDispatchTerms();
  const items = sortByIconOrder(heldBy(fleetOf(event), event, staff.team));
  if (!items.length) return null;
  const names = items.map(eq => eq.name).join(', ');
  return (
    <span
      className="inline-flex items-center gap-1 min-w-0 text-xs text-surface-faint"
      aria-label={`${t('Carrying')} ${names}`}
      data-testid={`team-carrying-${staff.team}`}
    >
      {items.map(eq => (
        <Tooltip key={eq.id} content={eq.name} placement="top" delay={200} closeDelay={0}>
          <span className="inline-flex shrink-0" data-testid={`team-carrying-item-${eq.name}`}>
            <EquipmentTypeIcon type={getEquipmentIconType(eq.name)} className="w-3.5 h-3.5 shrink-0" />
          </span>
        </Tooltip>
      ))}
    </span>
  );
}

/** Extension packs' chips on a unit's card (e.g. where it is working during an MCI). */
export function TeamExtensionChips({ staff, event, compact = false }: { staff: Staff; event: Event; compact?: boolean }) {
  const { UnitChips } = useDispatchExtras();
  return (
    <>
      {UnitChips.map((Chip, i) => (
        <Chip key={i} unit={staff} event={event} compact={compact} />
      ))}
    </>
  );
}

/** Extension packs' fields in a unit card's dropdown, each labeled like the card's Team heading. */
export function TeamExtensionFields({ staff, labelClassName, className = '' }: { staff: Staff; labelClassName: string; className?: string }) {
  const { unitFields } = useDispatchExtras();
  return (
    <>
      {unitFields(staff).map((field) => (
        <div key={field.label} className={className} data-testid={field.testId}>
          <div className={labelClassName}>{field.label}</div>
          <div className="text-xs text-surface-faint">{field.value}</div>
        </div>
      ))}
    </>
  );
}

/** Extension packs' buttons in a unit card's top-right corner (e.g. message the unit). */
export function TeamExtensionActions({ staff, event }: { staff: Staff; event: Event }) {
  const { UnitActions } = useDispatchExtras();
  return (
    <>
      {UnitActions.map((Action, i) => (
        <Action key={i} unit={staff} event={event} />
      ))}
    </>
  );
}

/** Status word for the card, with the equipment icon for equipment runs. */
export function TeamStatusText({ status, iconType }: { status: string; iconType: EquipmentIconType | null }) {
  const { t } = useDispatchTerms();
  if (isEquipmentIconStatus(status) && iconType) {
    return (
      <span className="inline-flex items-center gap-1 min-w-0">
        <span className="truncate">{getEquipmentStatusWord(status)}</span>
        <EquipmentTypeIcon type={iconType} />
      </span>
    );
  }
  // Icon-aware for any other status (Transporting, Pending Transport, etc. —
  // see STATUS_ICONS); the destination clinic name lives in the log now, not
  // the pill.
  return <StatusLabel status={status} text={t(status)} />;
}

export function TeamStatusSelect({
  staff,
  event,
  model,
  onStatusChange,
  onLocationChange,
  locationTracked = false,
}: {
  staff: Staff;
  event: Event;
  model: TeamStatusModel;
  onStatusChange: TeamCardProps['onStatusChange'];
  onLocationChange: TeamCardProps['onLocationChange'];
  /** The team's Location comes from live tracking (D66). */
  locationTracked?: boolean;
}) {
  const { t } = useDispatchTerms();
  const { statusOptions, teamEquipmentNames, teamEquipmentIconType, statusTone, clinics } = model;
  const extras = useDispatchExtras();
  // Some statuses need a detail picked first: the clinic for Transporting (when there are several), or an extension's (e.g. a zone).
  const [picking, setPicking] = useState<{ status: string; detail: StatusDetail } | null>(null);
  const detailFor = (status: string): StatusDetail | null =>
    status === 'Transporting'
      ? clinics.length > 1
        ? { label: t('Select clinic'), ariaLabel: 'Select destination clinic', options: clinics.map((c) => ({ key: c.id, label: c.name })) }
        : null
      : extras.statusDetail(status);
  const lastValidLocation = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (staff.location && staff.location !== 'Clinic') {
      lastValidLocation.current = staff.location;
    }
  }, [staff.location]);

  const pillClass = `${statusTone.fillClass} border ${statusTone.borderClass} rounded-full transition-colors`;

  if (picking) {
    return (
      <Dropdown isOpen onOpenChange={(isOpen) => { if (!isOpen) setPicking(null); }}>
        <DropdownTrigger>
          <Button size="sm" className={`w-full min-w-0 justify-start ${pillClass}`}>
            {picking.detail.label}
          </Button>
        </DropdownTrigger>
        <DropdownMenu
          aria-label={picking.detail.ariaLabel}
          emptyContent={picking.detail.emptyContent}
          onAction={(key) => {
            const { status } = picking;
            setPicking(null);
            onStatusChange(staff, status, String(key));
          }}
        >
          {picking.detail.options.map((option) => (
            <DropdownItem key={option.key}>{option.label}</DropdownItem>
          ))}
        </DropdownMenu>
      </Dropdown>
    );
  }

  return (
    <Select
      aria-label="Status"
      data-testid={`unit-status-${staff.team}`}
      selectedKeys={new Set([staff.status ?? ''])}
      onSelectionChange={(keys) => {
        const val = Array.from(keys as Set<string>)[0] || '';
        if (!val) {
          // The current status picked again (the list deselects it): when it comes with a detail (e.g. a
          // pack's place), offer the detail again so it can be changed without leaving the status.
          const current = staff.status ? detailFor(staff.status) : null;
          if (current) setPicking({ status: staff.status, detail: current });
          return;
        }
        const detail = detailFor(val);
        if (detail) {
          setPicking({ status: val, detail });
          return;
        }
        // A tracked team's Location is where it is, so a status change never moves it (D66). Nor does
        // moving between free statuses (In Clinic -> Available): Location and status are separate, so
        // only a unit coming back from somewhere (e.g. Returning Eq) goes back to its post.
        const betweenFreeStatuses = teamStatusMode(staff, event) === 'free' && statusOptions.includes(staff.status ?? '');
        if (val === 'Available' && !locationTracked && !betweenFreeStatuses) {
          const targetLocation =
            staff.originalPost ||
            event.pendingAssignments?.[staff.team]?.post ||
            lastValidLocation.current;

          if (targetLocation && targetLocation !== staff.location) {
            onLocationChange(staff, targetLocation);
          } else if (staff.location === 'Clinic') {
            onLocationChange(staff, '');
          }
        }
        onStatusChange(staff, val, val === 'Transporting' ? clinics[0]?.id : undefined);
      }}
      renderValue={(items) => {
        const key = items[0]?.key as string | undefined;
        return key ? <TeamStatusText status={key} iconType={teamEquipmentIconType} /> : null;
      }}
      classNames={{ base: 'min-w-0', trigger: pillClass, value: statusTone.onClass, selectorIcon: statusTone.onClass }}
    >
      {statusOptions.map((s) => (
        <SelectItem key={s} data-testid={`unit-status-option-${s}`}>
          {isEquipmentIconStatus(s) && teamEquipmentNames
            ? getEquipmentStatusMenuLabel(s, teamEquipmentNames)
            : t(s)}
        </SelectItem>
      ))}
    </Select>
  );
}

type LocateProps = Pick<TeamCardProps, 'canLocateOnMap' | 'onViewOnMap'>;

/**
 * The icon at the left of a unit's Location: shows the unit on the map. White, turning blue on hover, when its
 * location is on the map; grey and inert when it isn't.
 */
function LocateIcon({ staff, canLocateOnMap, onViewOnMap, children }: LocateProps & { staff: Staff; children: React.ReactNode }) {
  const can = !!canLocateOnMap && !!onViewOnMap;
  return (
    <button
      type="button"
      disabled={!can}
      // Keep the field from taking focus (or opening its list) when the icon is pressed.
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => {
        e.stopPropagation();
        if (can) onViewOnMap!(staff.team);
      }}
      className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center ${can ? 'cursor-pointer text-surface-light transition-colors hover:text-status-blue' : 'cursor-default text-surface-faint'}`}
      aria-label="View on map"
      title={can ? 'View on map' : `${staff.location || 'This location'} isn't on the map`}
      data-testid={`team-locate-${staff.team}`}
    >
      {children}
    </button>
  );
}

/** Read-only Location while live tracking writes it (D66), shaped like the editable field. */
function TrackedLocation({ staff, location, canLocateOnMap, onViewOnMap }: LocateProps & { staff: Staff; location: string }) {
  const { t } = useDispatchTerms();
  return (
    <div
      className="flex h-10 min-h-10 min-w-0 items-center gap-1 rounded-full border border-surface-liner bg-surface-deep px-3 text-sm text-surface-light"
      title={`${location || t('No location')} (live from TAK; not editable while connected)`}
      aria-label="Location (live)"
      data-testid="unit-live-location"
    >
      <LocateIcon staff={staff} canLocateOnMap={canLocateOnMap} onViewOnMap={onViewOnMap}>
        <Radio className="h-[18px] w-[18px] shrink-0 text-status-green" aria-hidden />
      </LocateIcon>
      <span className="min-w-0 truncate pl-1">{location || t('No location')}</span>
    </div>
  );
}

export function TeamLocationInput({
  staff,
  event,
  onLocationChange,
  tracked,
  canLocateOnMap,
  onViewOnMap,
}: LocateProps & {
  staff: Staff;
  event: Event;
  onLocationChange: TeamCardProps['onLocationChange'];
  tracked?: boolean;
}) {
  if (tracked) return <TrackedLocation staff={staff} location={staff.location} canLocateOnMap={canLocateOnMap} onViewOnMap={onViewOnMap} />;
  return <EditableTeamLocation staff={staff} event={event} onLocationChange={onLocationChange} canLocateOnMap={canLocateOnMap} onViewOnMap={onViewOnMap} />;
}

function EditableTeamLocation({
  staff,
  event,
  onLocationChange,
  canLocateOnMap,
  onViewOnMap,
}: LocateProps & {
  staff: Staff;
  event: Event;
  onLocationChange: TeamCardProps['onLocationChange'];
}) {
  const { t } = useDispatchTerms();
  const [locationInput, setLocationInput] = useState(staff.location || '');
  useEffect(() => {
    setLocationInput(staff.location || '');
  }, [staff.location]);

  // Extension packs' places come first (e.g. MCI zones), then Clinic, then the venue's posts (a tracked unit's field is locked anyway).
  // Memoized on those fields only: `event` is a new object on every snapshot, and every team card has one of these.
  const { locations: extensionLocations } = useDispatchExtras();
  const venuePosts = event.venue?.posts;
  const postOptions = useMemo(() => {
    const posts = (venuePosts || []).map(p => (typeof p === 'string' ? p : p.name));
    return Array.from(new Set([...extensionLocations, 'Clinic', ...posts]));
  }, [venuePosts, extensionLocations]);

  const commitTypedValue = () => {
    const value = locationInput.trim();
    if (value && value !== staff.location) onLocationChange(staff, value);
    return value;
  };

  return (
    <Autocomplete
      clearButtonProps={{ 'aria-label': 'Clear' }}
      aria-label="Location"
      startContent={(
        <LocateIcon staff={staff} canLocateOnMap={canLocateOnMap} onViewOnMap={onViewOnMap}>
          <MapPin className="h-[18px] w-[18px] shrink-0" aria-hidden />
        </LocateIcon>
      )}
      inputValue={locationInput}
      onInputChange={setLocationInput}
      onSelectionChange={(key) => {
        if (key) onLocationChange(staff, key as string);
      }}
      onKeyDown={(e) => {
        // Enter commits a custom (non-listed) value.
        if (e.key === 'Enter') commitTypedValue();
      }}
      onBlur={() => {
        // Clicking away commits a custom value; clearing the field clears the location.
        if (!commitTypedValue()) onLocationChange(staff, '');
      }}
      allowsCustomValue
      className="min-w-0"
      classNames={{
        base: 'min-w-0 data-[focus-visible=true]:outline-none data-[focus=true]:outline-none',
        // HeroUI lays the clear (x) button out as a real flex sibling of the
        // input (not an overlay), so its width — reserved even while
        // invisible pre-hover — was eating into the input's own width well
        // before the text reached the dropdown chevron. Taking it out of flow
        // and overlaying it instead frees that space for text, which can now
        // run underneath it exactly like the "clear" button does everywhere
        // else in this app. Below `sm` HeroUI shows the x whenever there is a value
        // (no hover on a phone), where it would sit on the text: there it shows only
        // while the field is being edited, in flow, so the text stops before it.
        clearButton: 'max-sm:hidden max-sm:group-data-[focus-within=true]:inline-flex sm:absolute sm:end-6 sm:top-1/2 sm:-translate-y-1/2',
      }}
      selectorButtonProps={staticSelectorButtonProps}
      inputProps={{
        classNames: {
          inputWrapper: 'bg-surface-deep text-surface-light border border-surface-liner rounded-full pl-3 group-data-[focus-visible=true]:ring-0 group-data-[focus-visible=true]:ring-offset-0 data-[focus-visible=true]:ring-0 data-[focus-visible=true]:ring-offset-0 focus-within:ring-0 focus:ring-0',
          input: 'bg-surface-deep pl-1 pe-0 !pe-0 w-full min-w-0 truncate data-[has-end-content=true]:pe-0 group-data-[has-end-content=true]:pe-0 data-[focus-visible=true]:ring-0 focus:ring-0 focus-visible:ring-0 outline-none focus:outline-none data-[focus=true]:outline-none',
        },
      }}
    >
      {postOptions.map(p => (
        <AutocompleteItem key={p}>{t(p)}</AutocompleteItem>
      ))}
    </Autocomplete>
  );
}

/** Status + location controls row. Clicks here must not toggle the card. */
export function TeamControlsRow(props: {
  staff: Staff;
  event: Event;
  model: TeamStatusModel;
  onStatusChange: TeamCardProps['onStatusChange'];
  onLocationChange: TeamCardProps['onLocationChange'];
  locationTracked?: boolean;
  canLocateOnMap?: boolean;
  onViewOnMap?: TeamCardProps['onViewOnMap'];
}) {
  const { locationTracked } = props;
  return (
    <div className="flex items-center gap-3">
      <div onClick={stopPropagation} onKeyDown={stopPropagation} className="min-w-0 flex-[1]">
        <TeamStatusSelect {...props} />
      </div>
      <div onClick={stopPropagation} onKeyDown={stopPropagation} className="min-w-0 flex-[1.5]">
        <TeamLocationInput
          staff={props.staff}
          event={props.event}
          onLocationChange={props.onLocationChange}
          tracked={locationTracked}
          canLocateOnMap={props.canLocateOnMap}
          onViewOnMap={props.onViewOnMap}
        />
      </div>
    </div>
  );
}

const iconButtonClass =
  'p-0 m-0 border-0 bg-transparent text-surface-light hover:text-status-blue transition-colors cursor-pointer flex items-center justify-center';

export function TeamActionsMenu({ staff, onEdit, onDelete, onRefreshPost, onNewCall }: Pick<TeamCardProps, 'staff' | 'onEdit' | 'onDelete' | 'onRefreshPost' | 'onNewCall'>) {
  const { t } = useDispatchTerms();
  return (
    <div onClick={stopPropagation} onKeyDown={stopPropagation}>
      <Dropdown placement="bottom-end" offset={6}>
        <DropdownTrigger>
          <button className={iconButtonClass} aria-label="Team actions" type="button">
            <MoreVertical className="h-4 w-4" />
          </button>
        </DropdownTrigger>
        <DropdownMenu
          aria-label="Team actions"
          itemClasses={{ base: 'px-3 py-2 text-sm text-surface-light rounded-xl' }}
          onAction={(key) => {
            if (key === 'refresh') onRefreshPost?.(staff.team);
            if (key === 'newCall') onNewCall?.(staff.team);
            if (key === 'edit') onEdit?.(staff);
            if (key === 'delete') onDelete?.(staff.team);
          }}
        >
          <DropdownItem key="newCall">{t('New Call')}</DropdownItem>
          <DropdownItem key="refresh">{t('Refresh Post')}</DropdownItem>
          <DropdownItem key="edit">{t('Edit')}</DropdownItem>
          <DropdownItem key="delete" className="text-status-red">{t('Delete')}</DropdownItem>
        </DropdownMenu>
      </Dropdown>
    </div>
  );
}

/** "Name [Cert] [Cert2] [Lead]" from a stored member string like "Name [Cert] (Lead)". */
export function formatMemberLine(member: string, t: (key: string) => string) {
  const isLead = member.includes('(Lead)');
  const withoutLead = member.replace(/\s*\(Lead\)\s*/g, '').trim();
  const certMatches = [...withoutLead.matchAll(/\[(.+?)\]/g)].map(match => match[1]).filter(Boolean);
  const name = withoutLead.replace(/\s*\[.+?\]/g, '').trim();
  const certText = certMatches.map(cert => `[${cert}]`).join(' ');
  const leadText = isLead ? ` [${t('Lead')}]` : '';
  return `${name}${certText ? ` ${certText}` : ''}${leadText}`.trim();
}

export function TeamMemberList({ staff, className }: { staff: Staff; className?: string }) {
  const { t } = useDispatchTerms();
  const memberLines = useMemo(() => {
    const members = Array.isArray(staff.members) ? staff.members : [];
    return members
      .filter((member): member is string => typeof member === 'string' && member.trim().length > 0)
      .map(member => formatMemberLine(member, t));
  }, [staff.members, t]);

  return (
    <div className={className}>
      {memberLines.map((line, index) => (
        <div key={`${staff.team}-member-${index}`} className="text-xs text-surface-faint truncate">
          {line}
        </div>
      ))}
      {memberLines.length === 0 && (
        <div className="text-xs text-surface-faint italic">{t('No members')}</div>
      )}
    </div>
  );
}

export { teamPostSlots, type TeamPostSlot } from '@/lib/postingTimes';

const UNASSIGNED_POST = '__unassigned__';

/**
 * The team's posts by posting time, styled like the member list beside it,
 * each editable (a click picks another post). Posts follow the posting
 * schedule; the team's Location is tracked separately (D66).
 */
export function TeamPostSchedule({
  staff,
  event,
  onPostAssignment,
  className,
  alignRight,
}: {
  staff: Staff;
  event: Event;
  onPostAssignment: NonNullable<TeamCardProps['onPostAssignment']>;
  className?: string;
  alignRight?: boolean;
}) {
  const { t } = useDispatchTerms();
  const slots = useMemo(() => teamPostSlots(event, staff.team), [event, staff.team]);
  const posts = useMemo(
    () => Array.from(new Set((event.eventPosts || []).map((p) => (typeof p === 'string' ? p : p.name)).filter(Boolean))),
    [event.eventPosts]
  );

  return (
    <div className={className}>
      {slots.map((slot) => (
        <Dropdown key={slot.time} placement={alignRight ? 'bottom-end' : 'bottom-start'}>
          <DropdownTrigger>
            <button
              type="button"
              className={`block w-full truncate text-xs text-surface-faint hover:text-surface-light ${alignRight ? 'text-right' : 'text-left'}`}
              aria-label={`Post from ${slot.time}: ${slot.post ?? 'unassigned'}. Change`}
            >
              {slot.post ? t(slot.post) : t('Unassigned')} ({slot.time}{slot.until ? `–${slot.until}` : '+'})
            </button>
          </DropdownTrigger>
          <DropdownMenu
            aria-label={`Post from ${slot.time}`}
            selectionMode="single"
            selectedKeys={new Set([slot.post ?? UNASSIGNED_POST])}
            className="max-h-64 overflow-y-auto"
            onAction={(key) => {
              const post = key === UNASSIGNED_POST ? null : (key as string);
              if (post === slot.post) return;
              if (post) onPostAssignment(slot.time, post, staff.team);
              else if (slot.post) onPostAssignment(slot.time, slot.post, '');
            }}
          >
            {[
              <DropdownItem key={UNASSIGNED_POST}>{t('Unassigned')}</DropdownItem>,
              ...posts.map((p) => <DropdownItem key={p}>{t(p)}</DropdownItem>),
            ]}
          </DropdownMenu>
        </Dropdown>
      ))}
      {slots.length === 0 && <div className="text-xs text-surface-faint italic">{t('No posting times')}</div>}
    </div>
  );
}

// In time order: entries added out of turn (a field phone, an edit) go where their time puts them.
const joinLog = (log: Staff['log']) => logToText(sortedLog(log));

export function TeamActivityLog({
  staff,
  event,
  updateEvent,
  compact,
  open,
}: Pick<TeamCardProps, 'staff' | 'event' | 'updateEvent'> & { compact?: boolean; open: boolean }) {
  const { t } = useDispatchTerms();
  const { UnitLogs } = useDispatchExtras();
  // Persistent local state for log text — never goes null to prevent flicker.
  const [logText, setLogText] = useState(() => joinLog(staff.log));
  const logFocusedRef = useRef(false);
  // Sync log text from props when not focused (prevents overwriting user edits).
  useEffect(() => {
    if (!logFocusedRef.current) setLogText(joinLog(staff.log));
  }, [staff.log]);

  return (
    <>
      <TrackingTextEntry
        mode="log"
        value={logText}
        onChange={(e) => setLogText(e.target.value)}
        onBlur={async () => {
          logFocusedRef.current = false;
          // Convert text back to log entries, keeping unchanged lines' timestamps.
          const newLog = textToLog(logText, sortedLog(staff.log));
          if (!newLog) return;
          const updatedStaff = event.staff.map(s => (s.team === staff.team ? { ...s, log: newLog } : s));
          await updateEvent({ staff: updatedStaff });
        }}
        onFocus={() => {
          logFocusedRef.current = true;
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            const now = new Date();
            const hhmm = hhmmOf(now);
            setLogText(prev => prev + `\n${hhmm} - `);
          }
        }}
        minRows={compact ? 3 : 4}
        maxRows={compact ? 4 : 5}
        variant="flat"
        placeholder={t('No log entries')}
        className="min-w-0"
        classNames={compact ? { input: 'text-xs' } : undefined}
      />
      {/* A closed card stays mounted, so only an open one loads these. */}
      {open && UnitLogs.map((Log, i) => <Log key={i} unit={staff} compact={compact} />)}
    </>
  );
}
