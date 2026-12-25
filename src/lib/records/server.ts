/**
 * Deleting an event's records on the server, and the retention purge (#42). Used by /api/records.
 *
 * Deleting an event takes everything kept for it: its document, every document under it (store.deleteTree),
 * and what extension packs keep elsewhere (ServerExtension.deleteEventData, e.g. login accounts). An event
 * on legal hold is refused. Each deletion leaves one audit row. Server-only.
 */
import type { Event } from '@/app/types';
import { AUDIT_COLLECTION, type AuditEntry } from '@/lib/services/audit';
import { callerIsAdmin, callerMay } from '@/lib/server/access';
import { usesPocketbase, type ServerCaller, type ServerStore } from '@/lib/server/serverStore';
import { serverExtensions } from '@/extensions/server';
import { isEventEnded, isEventScheduled } from '@/lib/eventStatus';
import { parseRecordSettings, purgeVerdict, RECORD_SETTINGS_ID, type RecordSettings } from './retention';

/** Who a deletion is recorded as: a signed-in account, or the scheduled purge. */
export interface RecordActor {
  uid: string;
  actor: string;
}

export const SCHEDULE_ACTOR: RecordActor = { uid: 'system', actor: 'Retention schedule' };

export type DeleteOutcome = { deleted: true } | { missing: true } | { held: true };

/** The event's fields that decide who may delete it and whether it's held. */
type EventFacts = Pick<Event, 'name' | 'userId' | 'ended' | 'endedAt' | 'legalHold'> & { orgId?: string };

/** Who may delete an event: its owner, a member of its organization, or an admin (as the rules allow). The first two need a role that may view events. */
export async function mayDeleteEvent(store: ServerStore, event: EventFacts, caller: ServerCaller): Promise<boolean> {
  if (await callerIsAdmin(store, caller)) return true;
  if (!(await callerMay(store, caller, 'viewEvents'))) return false;
  if (event.userId === caller.uid) return true;
  return typeof event.orgId === 'string' && (await store.orgMembers(event.orgId)).includes(caller.uid);
}

/** Deletes an event and everything kept for it, unless it is on legal hold. */
export async function deleteEventRecords(
  store: ServerStore,
  eventId: string,
  by: RecordActor,
  how: { action: 'event.delete' | 'event.purge'; detail?: string; now?: number },
): Promise<DeleteOutcome> {
  const event = (await store.get<EventFacts>(`events/${eventId}`)).data;
  if (!event) return { missing: true };
  if (event.legalHold === true) return { held: true };

  const notes: string[] = [];
  for (const pack of serverExtensions) {
    const note = await pack.deleteEventData?.(store, eventId);
    if (note) notes.push(note);
  }
  await store.deleteTree(`events/${eventId}`);
  // Its calendar entry (src/lib/calendar.ts) goes too.
  await store.deleteWhere('calendar', 'eventId', eventId);

  const detail = [how.detail, ...notes].filter(Boolean).join('; ');
  const row: AuditEntry = { t: how.now ?? Date.now(), uid: by.uid, actor: by.actor, action: how.action, eventId };
  if (event.name) row.target = String(event.name).slice(0, 200);
  if (detail) row.detail = detail.slice(0, 500);
  await store.add(AUDIT_COLLECTION, row);
  return { deleted: true };
}

export async function readRecordSettings(store: ServerStore): Promise<RecordSettings> {
  return parseRecordSettings((await store.get(`settings/${RECORD_SETTINGS_ID}`)).data ?? null);
}

export interface PurgeItem {
  id: string;
  name: string;
  endedAt: number;
}

export interface PurgeReport {
  deleteEndedAfterDays: number;
  /** Events retention deletes now (deleted already, unless this was a dry run). */
  due: PurgeItem[];
  /** Events retention would delete but a legal hold keeps. */
  held: PurgeItem[];
  /** How many were deleted (0 on a dry run). */
  deleted: number;
}

/** Finds ended events past the retention period and, unless `dryRun`, deletes them. */
export async function purgeEndedEvents(store: ServerStore, by: RecordActor, options: { dryRun?: boolean; now?: number } = {}): Promise<PurgeReport> {
  const now = options.now ?? Date.now();
  const settings = await readRecordSettings(store);
  const report: PurgeReport = { deleteEndedAfterDays: settings.deleteEndedAfterDays, due: [], held: [], deleted: 0 };
  if (settings.deleteEndedAfterDays <= 0) return report;

  const ended = await store.where<EventFacts>('events', 'ended', true);
  for (const { id, data } of ended) {
    const verdict = purgeVerdict(data, settings, now);
    if (verdict === 'keep') continue;
    const item = { id, name: String(data.name ?? ''), endedAt: Number(data.endedAt) };
    (verdict === 'held' ? report.held : report.due).push(item);
  }
  if (options.dryRun) return report;

  const day = (t: number) => new Date(t).toISOString().slice(0, 10);
  for (const item of report.due) {
    const outcome = await deleteEventRecords(store, item.id, by, {
      action: 'event.purge',
      detail: `retention: ended ${day(item.endedAt)}, kept ${settings.deleteEndedAfterDays} days`,
      now,
    });
    if ('deleted' in outcome) report.deleted++;
  }
  return report;
}

/** What clearing everything deletes (or, on a dry run, would). */
export interface ClearReport {
  events: number;
  /** How many of those events are running now. */
  running: number;
  /** Events on legal hold: they stay, with everything kept for them. */
  held: { id: string; name: string }[];
  venues: number;
  roster: number;
  /** False when uploaded venue maps have to be deleted elsewhere (Cloud Storage). */
  maps: boolean;
}

const isRunning = (event: Event) => event.status !== 'draft' && !isEventScheduled(event) && !isEventEnded(event);

/**
 * Clears the organization's records: every event with everything kept for it, the venues and their maps, the roster
 * and the calendar. Accounts, settings and the audit log stay, and so do events on legal hold. Deletes only with
 * `dryRun: false`. If it stops halfway, running it again finishes the job.
 */
export async function clearAllRecords(store: ServerStore, by: RecordActor, options: { dryRun: boolean }): Promise<ClearReport> {
  const [events, venues, roster] = await Promise.all([store.list<Event>('events'), store.list('venues'), store.list('roster')]);
  const nameOf = (e: { id: string; data: Event }) => ({ id: e.id, name: String(e.data.name ?? '') });
  const going = events.filter((e) => e.data.legalHold !== true);
  const held = events.filter((e) => e.data.legalHold === true).map(nameOf);
  const report: ClearReport = {
    events: going.length,
    running: going.filter((e) => isRunning(e.data)).length,
    held,
    venues: venues.length,
    roster: roster.length,
    maps: usesPocketbase(),
  };
  if (options.dryRun) return report;

  report.events = 0;
  for (const { id, data } of going) {
    // Asks again, so a hold placed in the meantime still counts.
    const outcome = await deleteEventRecords(store, id, by, { action: 'event.delete', detail: 'clearing all data' });
    if ('deleted' in outcome) report.events++;
    if ('held' in outcome) held.push(nameOf({ id, data }));
  }
  const keep = new Set(held.map((e) => e.id));
  for (const collection of ['venues', 'roster', 'rosterNotes', 'calendar', 'dispatchLogs']) {
    for (const { id, data } of await store.list<{ eventId?: string }>(collection)) {
      if (keep.has(id) || (data.eventId && keep.has(data.eventId))) continue;
      await store.deleteTree(`${collection}/${id}`);
    }
  }
  const staying = await Promise.all(held.map((e) => store.get(`events/${e.id}`)));
  report.maps = (await store.deleteUploads(JSON.stringify(staying))) !== null;
  await store.add(AUDIT_COLLECTION, {
    t: Date.now(),
    uid: by.uid,
    actor: by.actor,
    action: 'records.clear',
    detail: `${report.events} events, ${report.venues} venues, ${report.roster} people on the roster; ${held.length} events kept on legal hold`,
  } satisfies AuditEntry);
  return report;
}
