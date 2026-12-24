import type { Event } from '@/app/types';

/**
 * How a status looks. A status button or select is a solid fill with its own
 * text colour (`fillClass`, or `onClass` for the text alone); a chip that holds
 * one is an empty box outlined in the same colour (`chipClass`). Never the
 * status colour at low opacity behind text. Colours: src/lib/colorTokens.js.
 */
export type DispatchStatusColor = {
  borderClass: string;
  fillClass: string;
  /** The text colour that goes on fillClass (has-value: HeroUI's Select sets its own once it has a value). */
  onClass: string;
  textClass: string;
  chipClass: string;
  rowClass: string;
};

const DEFAULT_STATUS_COLOR: DispatchStatusColor = {
  borderClass: 'border-surface-liner',
  fillClass: 'bg-surface-liner text-surface-light',
  onClass: 'text-surface-light',
  textClass: 'text-surface-light',
  chipClass: 'border border-surface-liner bg-transparent',
  rowClass: '',
};

// Written out in full so Tailwind finds every class.
const RED: Omit<DispatchStatusColor, 'textClass' | 'rowClass'> = {
  borderClass: 'border-status-card-ring-red',
  fillClass: 'bg-status-card-red text-status-on-red hover:!bg-status-card-hover-red data-[hover=true]:!bg-status-card-hover-red data-[pressed=true]:!bg-status-card-hover-red',
  onClass: 'text-status-on-red group-data-[has-value=true]:text-status-on-red',
  chipClass: 'border border-status-card-ring-red bg-transparent',
};
const GREEN: Omit<DispatchStatusColor, 'textClass' | 'rowClass'> = {
  borderClass: 'border-status-card-ring-green',
  fillClass: 'bg-status-card-green text-status-on-green hover:!bg-status-card-hover-green data-[hover=true]:!bg-status-card-hover-green data-[pressed=true]:!bg-status-card-hover-green',
  onClass: 'text-status-on-green group-data-[has-value=true]:text-status-on-green',
  chipClass: 'border border-status-card-ring-green bg-transparent',
};
const BLUE: Omit<DispatchStatusColor, 'textClass' | 'rowClass'> = {
  borderClass: 'border-status-card-ring-blue',
  fillClass: 'bg-status-card-blue text-status-on-blue hover:!bg-status-card-hover-blue data-[hover=true]:!bg-status-card-hover-blue data-[pressed=true]:!bg-status-card-hover-blue',
  onClass: 'text-status-on-blue group-data-[has-value=true]:text-status-on-blue',
  chipClass: 'border border-status-card-ring-blue bg-transparent',
};
const YELLOW: Omit<DispatchStatusColor, 'textClass' | 'rowClass'> = {
  borderClass: 'border-status-card-ring-yellow',
  fillClass: 'bg-status-card-yellow text-status-on-yellow hover:!bg-status-card-hover-yellow data-[hover=true]:!bg-status-card-hover-yellow data-[pressed=true]:!bg-status-card-hover-yellow',
  onClass: 'text-status-on-yellow group-data-[has-value=true]:text-status-on-yellow',
  chipClass: 'border border-status-card-ring-yellow bg-transparent',
};
const red: DispatchStatusColor = { ...RED, textClass: 'text-status-red', rowClass: '' };
const redBusy: DispatchStatusColor = { ...RED, textClass: 'text-status-red', rowClass: 'bg-status-tint-red' };
const green: DispatchStatusColor = { ...GREEN, textClass: 'text-status-green', rowClass: '' };
const blue: DispatchStatusColor = { ...BLUE, textClass: 'text-status-blue', rowClass: '' };
const yellow: DispatchStatusColor = { ...YELLOW, textClass: 'text-status-orange', rowClass: '' };

/**
 * Background of the open call/clinic table row and its notes/log row. The tables sit on
 * surface-deep (the color an open team card takes), so the open row needs its own step:
 * a translucent border-gray lifts it in dark mode and dims it slightly in light mode.
 * Editable fields inside keep surface-deep (INLINE_CELL_INPUT_CLASS, TrackingTextEntry `filled`).
 */
export const TRACKING_ROW_OPEN_CLASS = 'bg-surface-liner/60';

/** Hovering a closed call/clinic row shows the open color, so clicking it does not change the color again. */
export const TRACKING_ROW_HOVER_CLASS = 'hover:bg-surface-liner/60';

/** Resolved call/clinic rows and cards: diagonal stripes in the hover color (globals.css). */
export const TRACKING_RESOLVED_CLASS = 'tracking-resolved';
/** The same on the phone's call/clinic cards, in their own hover color. */
export const TRACKING_RESOLVED_CARD_CLASS = 'tracking-resolved-card';
/** A resolved call's team chips and add button drop their fill so the stripes show beneath them. */
export const TRACKING_RESOLVED_CHIP_CLASS = '!bg-transparent';

export const STATUS_COLORS: Record<string, DispatchStatusColor> = {
  Available: green,
  Assigned: DEFAULT_STATUS_COLOR,
  Pending: DEFAULT_STATUS_COLOR,
  Detached: DEFAULT_STATUS_COLOR,
  Delivered: green,
  'Delivered Eq': yellow,
  Refusal: DEFAULT_STATUS_COLOR,
  NMM: DEFAULT_STATUS_COLOR,
  'Treat and Release': DEFAULT_STATUS_COLOR,
  Resolved: DEFAULT_STATUS_COLOR,
  Rolled: DEFAULT_STATUS_COLOR,
  'Rolled from Scene': DEFAULT_STATUS_COLOR,
  'Unable to Locate': DEFAULT_STATUS_COLOR,
  'On Break': blue,
  'In Clinic': blue,
  // MCI mode: Triage reads as on call, Treatment as clinic, Unavailable as the default gray.
  Triage: red,
  Treatment: blue,
  Unavailable: DEFAULT_STATUS_COLOR,
  'Retrieving Eq': yellow,
  'Returning Eq': yellow,
  'En Route Eq': yellow,
  Assisting: yellow,
  'En Route': redBusy,
  'On Scene': redBusy,
  Transporting: redBusy,
};

export function getStatusColor(status?: string | null): DispatchStatusColor {
  if (!status) return DEFAULT_STATUS_COLOR;
  return STATUS_COLORS[status] || DEFAULT_STATUS_COLOR;
}

const CLOSED_CALL_STATUSES = ['Resolved', 'Delivered', 'Delivered Eq', 'Refusal', 'NMM', 'Treat and Release'];
const EQ_RUN_STATUSES = ['Retrieving Eq', 'En Route Eq', 'Assisting'];

export function deriveTeamVisualStatus(status: string, event: Event, team: string): string {
  const onEqRun =
    !!event.calls?.some(c => c.equipmentTeams?.includes(team) && !CLOSED_CALL_STATUSES.includes(c.status)) ||
    EQ_RUN_STATUSES.includes(status);

  if (onEqRun) return 'En Route Eq';
  if (status === 'Returning Eq') return status;

  const activeCare = !!event.calls?.some(c => c.assignedTeam?.includes(team) && !CLOSED_CALL_STATUSES.includes(c.status));

  if (activeCare) return 'En Route';

  return status;
}

/**
 * `deriveTeamVisualStatus` for many units at once: the calls are scanned once
 * up front instead of twice per unit. Use it when looping over every unit.
 */
export function teamVisualStatusResolver(event: Pick<Event, 'calls'>): (status: string, team: string) => string {
  const onEqRun = new Set<string>();
  const onCall = new Set<string>();
  for (const call of event.calls || []) {
    if (CLOSED_CALL_STATUSES.includes(call.status)) continue;
    for (const team of call.equipmentTeams || []) onEqRun.add(team);
    if (Array.isArray(call.assignedTeam)) for (const team of call.assignedTeam) onCall.add(team);
  }
  return (status, team) => {
    if (onEqRun.has(team) || EQ_RUN_STATUSES.includes(status)) return 'En Route Eq';
    if (status === 'Returning Eq') return status;
    if (onCall.has(team)) return 'En Route';
    return status;
  };
}

const ROW_STATUS_PRIORITY = ['Transporting', 'On Scene', 'En Route'];

export function getRowStatusClass(statuses: string[]): string {
  for (const status of ROW_STATUS_PRIORITY) {
    if (statuses.includes(status)) {
      return getStatusColor(status).rowClass;
    }
  }
  return '';
}
