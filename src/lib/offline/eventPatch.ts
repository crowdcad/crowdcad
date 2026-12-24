import isEqual from 'lodash.isequal';
import type { Event } from '@/app/types';

/**
 * A board change as data, so it can wait on this computer while the connection is down and be applied later to
 * whatever the server holds by then (src/lib/offline/dispatchOutbox.ts).
 *
 * The board writes whole lists (every call, every team), which would overwrite what other dispatchers did in the
 * meantime. A patch instead names what changed: one field of one call, a log line added, a team removed. Applying
 * it to a newer event keeps everyone else's changes, and applying it twice changes nothing more (a resend after a
 * lost reply is harmless).
 */
export type PatchOp =
  /** A top-level field replaced, or cleared (value undefined). */
  | { op: 'set'; key: string; value?: unknown }
  /** A value inside a top-level map (postAssignments[time][post]); undefined clears it. */
  | { op: 'path'; path: string[]; value?: unknown }
  /** A new item in a list of things with ids. */
  | { op: 'insert'; key: string; id: string; value: unknown }
  /** Fields of one item changed; undefined clears a field. */
  | { op: 'fields'; key: string; id: string; fields: Record<string, unknown> }
  /** Lines added to a log: the event's own (no id), or one item's (`field` of item `id`). */
  | { op: 'append'; key: string; id?: string; field?: string; entries: unknown[] }
  | { op: 'remove'; key: string; id: string };

type Item = Record<string, unknown>;

/** Lists whose items have a stable id; changes to them merge item by item. */
const ID_LISTS: Record<string, (item: Item) => string | undefined> = {
  calls: (c) => c.id as string | undefined,
  staff: (s) => (s.id as string | undefined) ?? (s.team as string | undefined),
  supervisor: (s) => (s.id as string | undefined) ?? (s.team as string | undefined),
  eventEquipment: (e) => e.id as string | undefined,
  eventVehicles: (v) => v.id as string | undefined,
  clinics: (c) => c.id as string | undefined,
  dispatchZones: (z) => z.id as string | undefined,
};
/** Item fields that only ever grow at the end. */
const ITEM_LOGS = new Set(['log', 'custodyLog']);
/** Top-level lists that only ever grow at the end. */
const EVENT_LOGS = new Set(['eventLog']);
/** Top-level maps merged key by key, two levels deep. */
const MAPS = new Set(['postAssignments', 'pendingAssignments']);

const isPlainObject = (v: unknown): v is Item => !!v && typeof v === 'object' && !Array.isArray(v);

function idsUnique(list: Item[], idOf: (item: Item) => string | undefined): boolean {
  const seen = new Set<string>();
  for (const item of list) {
    const id = idOf(item);
    if (!id || seen.has(id)) return false;
    seen.add(id);
  }
  return true;
}

/** The entries `after` adds at the end of `before`, or null when it changed anything before them. */
function appended(before: unknown, after: unknown): unknown[] | null {
  const a = Array.isArray(before) ? before : [];
  const b = Array.isArray(after) ? after : [];
  if (b.length < a.length) return null;
  for (let i = 0; i < a.length; i++) if (!isEqual(a[i], b[i])) return null;
  return b.slice(a.length);
}

function diffMap(key: string, before: unknown, after: unknown, ops: PatchOp[]) {
  const a = isPlainObject(before) ? before : {};
  const b = isPlainObject(after) ? after : {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const av = a[k];
    const bv = b[k];
    if (isEqual(av, bv)) continue;
    if (isPlainObject(av) && isPlainObject(bv)) {
      for (const k2 of new Set([...Object.keys(av), ...Object.keys(bv)])) {
        if (!isEqual(av[k2], bv[k2])) ops.push({ op: 'path', path: [key, k, k2], value: bv[k2] });
      }
    } else {
      ops.push({ op: 'path', path: [key, k], value: bv });
    }
  }
}

function diffList(key: string, before: Item[], after: Item[], idOf: (item: Item) => string | undefined, ops: PatchOp[]) {
  const old = new Map(before.map((item) => [idOf(item)!, item]));
  const kept = new Set<string>();
  for (const item of after) {
    const id = idOf(item)!;
    kept.add(id);
    const prev = old.get(id);
    if (!prev) {
      ops.push({ op: 'insert', key, id, value: item });
      continue;
    }
    if (isEqual(prev, item)) continue;
    const fields: Record<string, unknown> = {};
    for (const f of new Set([...Object.keys(prev), ...Object.keys(item)])) {
      if (isEqual(prev[f], item[f])) continue;
      const added = ITEM_LOGS.has(f) ? appended(prev[f], item[f]) : null;
      if (added) {
        if (added.length) ops.push({ op: 'append', key, id, field: f, entries: added });
      } else {
        fields[f] = item[f];
      }
    }
    if (Object.keys(fields).length) ops.push({ op: 'fields', key, id, fields });
  }
  for (const id of old.keys()) if (!kept.has(id)) ops.push({ op: 'remove', key, id });
}

/** What changed from `before` to `after`, as ops that can be applied to a newer copy of the event. */
export function diffEvent(before: Event, after: Event): PatchOp[] {
  const a = before as unknown as Item;
  const b = after as unknown as Item;
  const ops: PatchOp[] = [];
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (key === 'id' || isEqual(a[key], b[key])) continue;
    const idOf = ID_LISTS[key];
    const av = a[key];
    const bv = b[key];
    if (idOf && Array.isArray(av) && Array.isArray(bv) && idsUnique(av as Item[], idOf) && idsUnique(bv as Item[], idOf)) {
      diffList(key, av as Item[], bv as Item[], idOf, ops);
    } else if (EVENT_LOGS.has(key) && appended(av, bv)) {
      ops.push({ op: 'append', key, entries: appended(av, bv)! });
    } else if (MAPS.has(key) && (isPlainObject(av) || av === undefined) && (isPlainObject(bv) || bv === undefined)) {
      diffMap(key, av, bv, ops);
    } else {
      ops.push({ op: 'set', key, value: bv });
    }
  }
  return ops;
}

function setPath(target: Item, path: string[], value: unknown): Item {
  const [head, ...rest] = path;
  const copy = { ...target };
  if (!rest.length) {
    if (value === undefined) delete copy[head];
    else copy[head] = value;
    return copy;
  }
  copy[head] = setPath(isPlainObject(copy[head]) ? (copy[head] as Item) : {}, rest, value);
  return copy;
}

function withoutDuplicates(existing: unknown[], entries: unknown[]): unknown[] {
  return entries.filter((e) => !existing.some((x) => isEqual(x, e)));
}

/**
 * The top-level fields of `event` that `ops` change, ready for the board's write. An item someone else deleted
 * meanwhile stays deleted (its field changes are dropped); one already there isn't inserted again; log lines
 * already there aren't added twice.
 */
export function applyPatch(event: Event, ops: PatchOp[]): Partial<Event> {
  const base = event as unknown as Item;
  const out: Item = {};
  const current = (key: string) => (key in out ? out[key] : base[key]);

  for (const o of ops) {
    if (o.op === 'set') {
      out[o.key] = o.value;
    } else if (o.op === 'path') {
      const [key, ...rest] = o.path;
      const map = current(key);
      out[key] = setPath(isPlainObject(map) ? map : {}, rest, o.value);
    } else {
      const idOf = ID_LISTS[o.key];
      const list = (Array.isArray(current(o.key)) ? current(o.key) : []) as Item[];
      if (o.op === 'append' && !o.id) {
        out[o.key] = [...list, ...withoutDuplicates(list, o.entries)];
      } else if (!idOf) {
        continue;
      } else if (o.op === 'insert') {
        if (!list.some((item) => idOf(item) === o.id)) out[o.key] = [...list, o.value];
      } else if (o.op === 'remove') {
        out[o.key] = list.filter((item) => idOf(item) !== o.id);
      } else {
        out[o.key] = list.map((item) => {
          if (idOf(item) !== o.id) return item;
          if (o.op === 'append') {
            const log = Array.isArray(item[o.field!]) ? (item[o.field!] as unknown[]) : [];
            return { ...item, [o.field!]: [...log, ...withoutDuplicates(log, o.entries)] };
          }
          const next = { ...item };
          for (const [f, v] of Object.entries(o.fields)) {
            if (v === undefined) delete next[f];
            else next[f] = v;
          }
          return next;
        });
      }
    }
  }
  return out as Partial<Event>;
}

/** The event as it will be once `ops` are applied. */
export function patched(event: Event, ops: PatchOp[]): Event {
  const changes = applyPatch(event, ops) as Item;
  const next = { ...(event as unknown as Item), ...changes };
  for (const [k, v] of Object.entries(changes)) if (v === undefined) delete next[k];
  return next as unknown as Event;
}

/**
 * The ops that can't apply to `event` because what they change is gone (another dispatcher deleted the call or
 * team). applyPatch leaves these out; the sender keeps them so the dispatcher is told.
 */
export function orphanedOps(event: Event, ops: readonly PatchOp[]): PatchOp[] {
  const base = event as unknown as Item;
  const added = new Set(ops.flatMap((o) => (o.op === 'insert' ? [`${o.key}:${o.id}`] : [])));
  return ops.filter((o) => {
    if ((o.op !== 'fields' && o.op !== 'append') || !o.id || added.has(`${o.key}:${o.id}`)) return false;
    const idOf = ID_LISTS[o.key];
    const list = base[o.key];
    return !!idOf && !(Array.isArray(list) && (list as Item[]).some((item) => idOf(item) === o.id));
  });
}
