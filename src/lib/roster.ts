import type { Event } from '@/app/types';
import { dbService } from '@/lib/services';

/**
 * The organization's staff roster (the Roster page, admins only): people who staff events, used to fill in
 * team members during event setup. No photos. `eventsStaffed` goes up once per event a person is on when the
 * event is saved (`staffedEventIds` remembers which), and admins can correct it by hand.
 */
export interface RosterPerson {
  id: string;
  name: string;
  /** Licensure or certification, e.g. "EMT", "Paramedic". */
  licensure?: string;
  eventsStaffed?: number;
  /** Events already counted in `eventsStaffed`. */
  staffedEventIds?: string[];
  region?: string;
  email?: string;
  phone?: string;
  notes?: string;
  /** The person's role (src/lib/roles.ts): shown here, and set on their account too when they have one. */
  role?: string;
  updatedAt?: number;
}

export type RosterFields = Omit<RosterPerson, 'id' | 'staffedEventIds' | 'updatedAt'>;

export const ROSTER_COLLECTION = 'roster';
/** Each person's notes, by the roster entry's id: admins only, so a person reading their own entry never sees them. */
export const ROSTER_NOTES_COLLECTION = 'rosterNotes';

const LIMITS: Record<keyof Omit<RosterFields, 'eventsStaffed'>, number> = { name: 80, licensure: 40, region: 80, email: 120, phone: 40, notes: 1000, role: 20 };

const OPTIONAL_FIELDS = ['licensure', 'region', 'email', 'phone', 'notes', 'role'] as const;

/** Trimmed, length-capped fields; empty optional fields dropped. */
export function cleanRosterFields(input: RosterFields): RosterFields {
  const out: RosterFields = { name: input.name.trim().replace(/\s+/g, ' ').slice(0, LIMITS.name) };
  for (const key of OPTIONAL_FIELDS) {
    const v = (input[key] ?? '').trim().slice(0, LIMITS[key]);
    // Emails are kept lowercase: a person finds their own entry by their sign-in email.
    if (v) out[key] = key === 'email' ? v.toLowerCase() : v;
  }
  const n = Math.floor(Number(input.eventsStaffed ?? 0));
  out.eventsStaffed = Number.isFinite(n) && n > 0 ? n : 0;
  return out;
}

/** A stored member string ("Jane Doe [EMT] (Lead)") as a plain name. */
export function memberName(member: string): string {
  return member.replace(/\s*\(Lead\)\s*$/, '').replace(/\s*\[[^\]]*\]\s*$/, '').trim();
}

/**
 * A stored member string as it reads in a list: "Jane Doe [EMT] (Lead)" becomes "Jane Doe (EMT, lead)".
 * With no certification stored, the roster's licensure for that name is used when there is one.
 */
export function memberLabel(member: string, roster: RosterPerson[] = []): string {
  const name = memberName(member);
  const lead = /\(Lead\)\s*$/.test(member);
  const cert = member.match(/\[([^\]]*)\]/)?.[1]?.trim() || findRosterPerson(roster, name)?.licensure?.trim() || '';
  const extra = [cert, lead ? 'lead' : ''].filter(Boolean).join(', ');
  return extra ? `${name} (${extra})` : name;
}

/** Everyone named on an event's teams and supervisor units. */
export function staffedNames(event: Partial<Pick<Event, 'staff' | 'supervisor'>>): string[] {
  const names = [...(event.staff ?? []).flatMap((t) => t.members ?? []), ...(event.supervisor ?? []).map((s) => s.member ?? '')].map(memberName);
  return [...new Set(names.filter(Boolean))];
}

const norm = (s: string) => s.trim().toLowerCase();

/** The roster person with this name (case-insensitive), if exactly one. */
export function findRosterPerson(roster: RosterPerson[], name: string): RosterPerson | undefined {
  const hits = roster.filter((p) => norm(p.name) === norm(name));
  return hits.length === 1 ? hits[0] : undefined;
}

/** Roster names for a name box: none until something is typed, then the closest few (starting with it first). */
export function rosterSuggestions(roster: RosterPerson[], typed: string, limit = 8): RosterPerson[] {
  const q = norm(typed);
  if (!q) return [];
  const starts = roster.filter((p) => norm(p.name).startsWith(q));
  const contains = roster.filter((p) => !norm(p.name).startsWith(q) && norm(p.name).includes(q));
  return [...starts, ...contains].filter((p) => norm(p.name) !== q).slice(0, limit);
}

/** The count updates for people on this event who haven't been counted for it yet. */
export function staffedUpdates(roster: RosterPerson[], eventId: string, names: string[]): { id: string; eventsStaffed: number; staffedEventIds: string[] }[] {
  const out: { id: string; eventsStaffed: number; staffedEventIds: string[] }[] = [];
  for (const name of names) {
    const p = findRosterPerson(roster, name);
    if (!p || (p.staffedEventIds ?? []).includes(eventId) || out.some((u) => u.id === p.id)) continue;
    // Keep the most recent events only: enough to stop an edited event counting twice.
    out.push({ id: p.id, eventsStaffed: (p.eventsStaffed ?? 0) + 1, staffedEventIds: [...(p.staffedEventIds ?? []), eventId].slice(-200) });
  }
  return out;
}

/**
 * Everyone on the roster, with their notes (admins only). Entries from before notes were kept apart (or with
 * a mixed-case email) are moved over the first time an admin loads them.
 */
export async function listRoster({ readOnly = false }: { readOnly?: boolean } = {}): Promise<RosterPerson[]> {
  // readOnly: a role with "See the whole roster" (not an admin) gets the entries without notes, and moves nothing.
  const [docs, noteDocs] = await Promise.all([
    dbService.getCollection<Omit<RosterPerson, 'id'>>(ROSTER_COLLECTION),
    readOnly ? Promise.resolve([]) : dbService.getCollection<{ notes?: string }>(ROSTER_NOTES_COLLECTION).catch(() => []),
  ]);
  const notes = new Map(noteDocs.filter((d) => d.exists && d.data).map((d) => [d.id, d.data!.notes ?? '']));
  const people = docs
    .filter((d) => d.exists && d.data)
    .map((d) => ({ ...(d.data as Omit<RosterPerson, 'id'>), id: d.id }));
  if (readOnly) {
    return people
      .map((p) => {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { notes: _notes, staffedEventIds: _ids, ...rest } = p;
        return { ...rest, email: p.email?.toLowerCase() };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  await Promise.all(
    people.map(async (p) => {
      const legacyNotes = p.notes && !notes.has(p.id);
      const email = p.email?.toLowerCase();
      if (!legacyNotes && email === p.email) return;
      try {
        if (legacyNotes) await dbService.setDocument(ROSTER_NOTES_COLLECTION, p.id, { notes: p.notes });
        await dbService.updateDocument(ROSTER_COLLECTION, p.id, { ...(legacyNotes ? { notes: '' } : {}), ...(email !== p.email ? { email } : {}) });
        if (legacyNotes) notes.set(p.id, p.notes!);
      } catch (err) {
        console.error('Roster: could not move notes', err);
      }
    })
  );
  return people.map((p) => ({ ...p, email: p.email?.toLowerCase(), notes: notes.get(p.id) ?? p.notes ?? '' })).sort((a, b) => a.name.localeCompare(b.name));
}

/** The roster entry with this sign-in email, without notes: what anyone signed in may see of the roster. */
export async function myRosterEntry(email: string | null | undefined): Promise<RosterPerson | null> {
  if (!email) return null;
  const docs = await dbService.queryCollection<Omit<RosterPerson, 'id'>>(ROSTER_COLLECTION, [{ field: 'email', op: '==', value: email.toLowerCase() }]);
  const d = docs.find((x) => x.exists && x.data);
  if (!d) return null;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { notes: _notes, staffedEventIds: _ids, ...rest } = d.data as Omit<RosterPerson, 'id'>;
  return { ...rest, id: d.id };
}

/** An edit's fields: an optional field left empty is written empty, since an update keeps any field it leaves out. */
export function rosterUpdateFields(fields: RosterFields): RosterFields {
  const cleaned = cleanRosterFields(fields);
  return { ...Object.fromEntries(OPTIONAL_FIELDS.map((k) => [k, ''])), ...cleaned };
}

/** Saves a person; their notes go to ROSTER_NOTES_COLLECTION (the entry itself keeps none). */
export async function saveRosterPerson(id: string | null, fields: RosterFields): Promise<void> {
  const notes = cleanRosterFields(fields).notes ?? '';
  let personId = id;
  if (id) await dbService.updateDocument(ROSTER_COLLECTION, id, { ...rosterUpdateFields(fields), notes: '', updatedAt: Date.now() } as Record<string, unknown>);
  else {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { notes: _n, ...rest } = cleanRosterFields(fields);
    personId = await dbService.addDocument(ROSTER_COLLECTION, { ...rest, updatedAt: Date.now(), staffedEventIds: [] });
  }
  if (personId && (id || notes)) await dbService.setDocument(ROSTER_NOTES_COLLECTION, personId, { notes });
}

export async function deleteRosterPerson(id: string): Promise<void> {
  await dbService.deleteDocument(ROSTER_COLLECTION, id);
  await dbService.deleteDocument(ROSTER_NOTES_COLLECTION, id).catch(() => {});
}

/** Counts this event for these people where they are on the roster (once per event). Admins only; quiet on failure. */
export async function recordStaffed(eventId: string, names: string[]): Promise<void> {
  if (!names.length) return;
  try {
    const updates = staffedUpdates(await listRoster(), eventId, names);
    await Promise.all(updates.map(({ id, ...data }) => dbService.updateDocument(ROSTER_COLLECTION, id, data)));
  } catch (err) {
    console.error('Roster: could not update events staffed', err);
  }
}
