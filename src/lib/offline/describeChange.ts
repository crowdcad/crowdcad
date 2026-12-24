import type { Event } from '@/app/types';
import { shownLogLine } from '@/lib/logText';
import type { PatchOp } from './eventPatch';

/**
 * A board change in words, for the list of waiting and refused changes. The board logs most of what it does, so
 * those lines say it best; fields are named only when nothing was logged.
 */
type Item = Record<string, unknown>;

const KINDS: Record<string, string> = {
  calls: 'Call',
  staff: 'Team',
  supervisor: 'Supervisor',
  eventEquipment: 'Equipment',
  eventVehicles: 'Vehicle',
  clinics: 'Clinic',
  dispatchZones: 'Zone',
};

const FIELDS: Record<string, string> = {
  assignedTeam: 'teams',
  chiefComplaint: 'complaint',
  gender: 'sex',
  clinicSpot: 'spot',
  transportUnit: 'transport unit',
  postAssignments: 'Posting schedule',
  pendingAssignments: 'Posting schedule',
  eventLog: 'Event log',
};
/** Kept by the board for itself; saying they changed tells nobody anything. */
const HIDDEN = new Set(['statusSince', 'log', 'updatedAt']);

const words = (key: string) => FIELDS[key] ?? key.replace(/([A-Z])/g, ' $1').toLowerCase();
const text = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
const messages = (entries: unknown[]) => entries.map((e) => shownLogLine(text((e as Item | null)?.message))).filter(Boolean);

function nameOf(key: string, item: Item | undefined): string {
  const kind = KINDS[key] ?? words(key);
  if (!item) return kind;
  if (key === 'calls') return item.order === undefined ? kind : `${kind} ${text(item.order)}`;
  return `${kind} ${text(item.team) || text(item.name)}`.trim();
}

/** One line per thing changed. `event` names calls and teams; without it (or once deleted) only their kind shows. */
export function describeChange(ops: readonly PatchOp[], event?: Event): string[] {
  const inserted = new Map(ops.flatMap((o) => (o.op === 'insert' ? [[`${o.key}:${o.id}`, o.value as Item] as const] : [])));
  const find = (key: string, id: string) =>
    inserted.get(`${key}:${id}`) ?? ((event as unknown as Item | undefined)?.[key] as Item[] | undefined)?.find((i) => i.id === id || i.team === id);

  const lines = new Map<string, string[]>();
  const add = (name: string, ...parts: string[]) => lines.set(name, [...(lines.get(name) ?? []), ...parts.filter(Boolean)]);
  const logged = new Set(ops.flatMap((o) => (o.op === 'append' && o.id && messages(o.entries).length ? [`${o.key}:${o.id}`] : [])));

  for (const o of ops) {
    if (o.op === 'insert') {
      const v = o.value as Item;
      const about = o.key === 'calls' ? [text(v.location), text(v.chiefComplaint), text(v.age), text(v.gender)] : [];
      add(nameOf(o.key, v), ['added', ...about].filter(Boolean).join(', '));
    } else if (o.op === 'remove') {
      add(nameOf(o.key, find(o.key, o.id)), 'removed');
    } else if (o.op === 'append') {
      add(o.id ? nameOf(o.key, find(o.key, o.id)) : words(o.key), ...messages(o.entries));
    } else if (o.op === 'fields') {
      const name = nameOf(o.key, find(o.key, o.id));
      const changed = logged.has(`${o.key}:${o.id}`)
        ? // The log says what happened, but never what was typed into the notes.
          Object.entries(o.fields).filter(([k]) => k === 'notes')
        : Object.entries(o.fields).filter(([k]) => !HIDDEN.has(k));
      add(name, ...changed.map(([k, v]) => (text(v) ? `${words(k)}: ${text(v)}` : `${words(k)} changed`)));
    } else if (o.op === 'path') {
      add(words(o.path[0]), [...o.path.slice(1), text(o.value) || 'cleared'].join(', '));
    } else if (!HIDDEN.has(o.key)) {
      add(words(o.key), 'changed');
    }
  }
  return [...lines].map(([name, parts]) => {
    const label = name.charAt(0).toUpperCase() + name.slice(1);
    return parts.length ? `${label}: ${[...new Set(parts)].join('; ')}` : `${label}: changed`;
  });
}
