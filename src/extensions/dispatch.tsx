'use client';
/**
 * Extension packs' contributions to the dispatch page, combined into one
 * value and shared with every component on the page through context, so a
 * team card (or any other part) can ask for them without prop drilling.
 */
import { createContext, useContext, type ComponentType, type ReactNode } from 'react';
import type { Call, Event, Staff } from '@/app/types';
import type { MapOverlay } from '@/components/modals/event/venuemapmodal';
import type { DispatchContribution, LogRow, PanelTab, StatusDetail, UnitField } from './types';

export interface DispatchExtras {
  tabs: PanelTab[];
  strip: ReactNode | null;
  toolbar: ReactNode[];
  mounted: ReactNode[];
  navbar: ReactNode[];
  mapOverlay: MapOverlay | undefined;
  background: ReactNode[];
  logRows: LogRow[];
  LogFeeds: NonNullable<DispatchContribution['LogFeed']>[];
  UnitLogs: NonNullable<DispatchContribution['UnitLog']>[];
  statusOptions: (unit: Staff) => string[] | null;
  statusDetail: (status: string) => StatusDetail | null;
  /** Every pack's fields and log lines for a status change, combined. */
  statusPatch: (event: Event, unit: Staff, status: string, detail?: string) => { patch: Partial<Staff>; logMessages: string[] };
  /** Every pack's fields and log lines for a Location changed by hand, combined. */
  locationPatch: (event: Event, unit: Staff, location: string) => { patch: Partial<Staff>; logMessages: string[] };
  UnitChips: ComponentType<{ unit: Staff; event: Event; compact?: boolean }>[];
  unitFields: (unit: Staff) => UnitField[];
  UnitActions: ComponentType<{ unit: Staff; event: Event }>[];
  CallChips: ComponentType<{ call: Call }>[];
  CallRowFooters: ComponentType<{ call: Call }>[];
  CallNumberMarks: ComponentType<{ call: Call }>[];
  CallAddMenuItems: ComponentType<{ call: Call }>[];
  callAddAttention: (call: Call) => boolean;
  locations: string[];
}

const first = <T,>(values: (T | null | undefined)[]): T | null => values.find((v) => v !== null && v !== undefined) ?? null;

type UnitPatch = { patch: Partial<Staff>; logMessage?: string };
const combinePatches = (results: (UnitPatch | null | undefined)[]): { patch: Partial<Staff>; logMessages: string[] } => {
  const given = results.filter((r): r is UnitPatch => !!r);
  return {
    patch: Object.assign({}, ...given.map((r) => r.patch)),
    logMessages: given.flatMap((r) => (r.logMessage ? [r.logMessage] : [])),
  };
};

export function mergeDispatch(parts: DispatchContribution[]): DispatchExtras {
  return {
    tabs: parts.flatMap((p) => p.tabs ?? []),
    strip: first(parts.map((p) => p.strip)),
    toolbar: parts.flatMap((p) => (p.toolbar ? [p.toolbar] : [])),
    mounted: parts.flatMap((p) => (p.mounted ? [p.mounted] : [])),
    navbar: parts.flatMap((p) => (p.navbar ? [p.navbar] : [])),
    mapOverlay: first(parts.map((p) => p.mapOverlay)) ?? undefined,
    background: parts.flatMap((p) => (p.background ? [p.background] : [])),
    logRows: parts.flatMap((p) => p.logRows ?? []),
    LogFeeds: parts.flatMap((p) => (p.LogFeed ? [p.LogFeed] : [])),
    UnitLogs: parts.flatMap((p) => (p.UnitLog ? [p.UnitLog] : [])),
    statusOptions: (unit) => first(parts.map((p) => p.statusOptions?.(unit))),
    statusDetail: (status) => first(parts.map((p) => p.statusDetail?.(status))),
    statusPatch: (event, unit, status, detail) => combinePatches(parts.map((p) => p.statusPatch?.(event, unit, status, detail))),
    locationPatch: (event, unit, location) => combinePatches(parts.map((p) => p.locationPatch?.(event, unit, location))),
    UnitChips: parts.flatMap((p) => (p.UnitChip ? [p.UnitChip] : [])),
    unitFields: (unit) => parts.flatMap((p) => p.unitFields?.(unit) ?? []),
    UnitActions: parts.flatMap((p) => (p.UnitAction ? [p.UnitAction] : [])),
    CallChips: parts.flatMap((p) => (p.CallChip ? [p.CallChip] : [])),
    CallRowFooters: parts.flatMap((p) => (p.CallRowFooter ? [p.CallRowFooter] : [])),
    CallNumberMarks: parts.flatMap((p) => (p.CallNumberMark ? [p.CallNumberMark] : [])),
    CallAddMenuItems: parts.flatMap((p) => (p.CallAddMenuItems ? [p.CallAddMenuItems] : [])),
    callAddAttention: (call) => parts.some((p) => p.callAddAttention?.(call)),
    locations: parts.flatMap((p) => p.locations ?? []),
  };
}

export const NO_DISPATCH_EXTRAS: DispatchExtras = mergeDispatch([]);

const DispatchExtrasContext = createContext<DispatchExtras>(NO_DISPATCH_EXTRAS);
export const DispatchExtrasProvider = DispatchExtrasContext.Provider;
export const useDispatchExtras = () => useContext(DispatchExtrasContext);
