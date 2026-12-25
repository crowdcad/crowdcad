/**
 * Event records from the browser (#41, #42): deleting an event, legal hold, the retention setting and
 * the purge. Deleting and purging go through /api/records, which deletes everything kept for an event
 * (src/lib/records/server.ts). Where the server has no database credentials (it answers 501, as on the
 * local emulators) the browser deletes the event document itself, as the rules allow, and the purge
 * isn't available.
 */
import { auditLog, dbService, ServiceError, type ServiceUser, type Unsubscribe } from '@/lib/services';
import { currentAuthToken } from '@/lib/services/apiToken';
import type { Event } from '@/app/types';
import { SETTINGS_COLLECTION } from '@/lib/securitySettings';
import { describeRetention, parseRecordSettings, RECORD_SETTINGS_ID, RECORD_SETTINGS_KEY, DEFAULT_RECORD_SETTINGS, type RecordSettings } from './retention';
import type { ClearReport, PurgeReport } from './server';
import { loadExtensionData, withMember } from '@/extensions';
import { buildEventRecord, eventRecordFileName, type EventRecord } from './eventRecord';

export type { ClearReport, PurgeReport };

/** The event is on legal hold, so it can't be deleted. */
export class LegalHoldError extends Error {
  constructor() {
    super('This event is on legal hold. Release the hold before deleting it.');
  }
}

/** The server can't do this here (no database credentials, or no such route). */
export class RecordsServerUnavailable extends Error {
  constructor() {
    super("This needs the server's database credentials, which this deployment doesn't have.");
  }
}

// On the Firebase emulators the server has no emulator credentials of its own.
const usesEmulator = process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATOR === 'true' && process.env.NEXT_PUBLIC_BACKEND !== 'pocketbase';

async function callRecords(body: Record<string, unknown>): Promise<Response> {
  if (usesEmulator) throw new RecordsServerUnavailable();
  const token = await currentAuthToken();
  if (!token) throw new Error('Sign in again.');
  let res: Response;
  try {
    res = await fetch('/api/records', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  } catch {
    throw new RecordsServerUnavailable();
  }
  if (res.status === 404 || res.status === 501) throw new RecordsServerUnavailable();
  return res;
}

async function refusal(res: Response): Promise<Error> {
  const body = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  if (body.code === 'held') return new LegalHoldError();
  return new Error(body.error || `The server refused (${res.status}).`);
}

/**
 * Deletes an event and everything kept for it. Refuses an event on legal hold (LegalHoldError). The
 * server records the deletion in the audit log; the browser fallback records it itself.
 */
export async function deleteEvent(eventId: string, name?: string): Promise<void> {
  try {
    const res = await callRecords({ action: 'delete', eventId });
    if (!res.ok) throw await refusal(res);
    return;
  } catch (err) {
    if (!(err instanceof RecordsServerUnavailable)) throw err;
  }
  const snap = await dbService.getDocument<Event>('events', eventId);
  if (!snap.exists) return;
  if (snap.data?.legalHold === true) throw new LegalHoldError();
  await dbService.deleteDocument('events', eventId);
  void auditLog.record({ action: 'event.delete', eventId, target: name ?? snap.data?.name });
}

/** An event's full record (src/lib/records/eventRecord.ts). Fails rather than leave a part out. */
async function readEventRecord(eventId: string, exportedBy: string): Promise<EventRecord> {
  const snap = await dbService.getDocument<Event>('events', eventId);
  if (!snap.exists || !snap.data) throw new Error('Event not found.');
  const event = await loadExtensionData(eventId, snap.data);
  const [audit, parts] = await Promise.all([
    auditLog.forEvent(eventId),
    Promise.all(withMember('eventRecord').map(async (x) => [x.id, await x.eventRecord(eventId, event)] as const)),
  ]);
  return buildEventRecord({ eventId, event, audit, packs: Object.fromEntries(parts), exportedBy, now: Date.now() });
}

/**
 * An event's full record as JSON, for its owner or an admin, and the file name to save it under. Recorded in
 * the audit log.
 */
export async function exportEventRecord(eventId: string, exportedBy: string): Promise<{ fileName: string; json: string }> {
  const record = await readEventRecord(eventId, exportedBy);
  void auditLog.record({ action: 'event.export', eventId, target: record.event.name, detail: 'full record (JSON)' });
  return { fileName: eventRecordFileName(record.event.name, eventId, Date.parse(record.exportedAt)), json: JSON.stringify(record, null, 2) };
}

/** The organization's collections besides events, by their name in the download. */
const ORGANIZATION_PARTS = {
  venues: 'venues',
  roster: 'roster',
  rosterNotes: 'rosterNotes',
  calendar: 'calendar',
  accounts: 'users',
  settings: 'settings',
  dispatchVocabularyPresets: 'dispatchVocabularyPresets',
  dispatchLogs: 'dispatchLogs',
  auditLog: 'audit',
} as const;

/** Every document of a collection; none when this server doesn't have it (an optional or newer one). */
async function everything(collection: string): Promise<Record<string, unknown>[]> {
  try {
    const docs = await dbService.getCollection<Record<string, unknown>>(collection);
    return docs.map((d) => ({ ...d.data, id: d.id }));
  } catch (err) {
    if (err instanceof ServiceError && err.code === 'not-found') return [];
    throw err;
  }
}

/**
 * Everything the organization keeps, as one JSON file for an admin: every event's full record and every venue, roster
 * entry, calendar entry, account (never passwords), setting and audit row. Venue maps are images, so only their links
 * are in it. The file comes as parts to save one after another, because it can be very large. Fails rather than leave
 * a part out; `onProgress` hears how many events are done.
 */
export async function exportAllRecords(by: string, onProgress?: (done: number, total: number) => void): Promise<{ fileName: string; parts: string[]; events: number }> {
  const exportedAt = new Date().toISOString();
  const events = await dbService.getCollection<Event>('events');
  const head = JSON.stringify({ format: 'crowdcad.organization-records', version: 1, exportedAt, exportedBy: by }, null, 2);
  const parts = [head.slice(0, -2), ',\n  "events": ['];
  let saved = 0;
  for (const [i, e] of events.entries()) {
    onProgress?.(i, events.length);
    let record: EventRecord;
    try {
      record = await readEventRecord(e.id, by);
    } catch (err) {
      // Someone deleted it since the list was read, so there's nothing left of it to save.
      if (!(await dbService.getDocument('events', e.id)).exists) continue;
      throw err;
    }
    parts.push(saved++ ? ',\n' : '\n', JSON.stringify(record, null, 2));
  }
  parts.push('\n  ]');
  for (const [name, collection] of Object.entries(ORGANIZATION_PARTS)) {
    parts.push(`,\n  "${name}": `, JSON.stringify(await everything(collection), null, 2));
  }
  parts.push('\n}\n');
  void auditLog.record({ action: 'records.export', detail: `${saved} events and everything else (JSON)` });
  return { fileName: `CrowdCAD_All_Records_${exportedAt.slice(0, 10)}.json`, parts, events: saved };
}

/** Clears the organization's records (admins): with `dryRun`, only counts what would go. */
export async function clearAllRecords(dryRun: boolean): Promise<ClearReport> {
  const res = await callRecords({ action: 'clear', dryRun });
  if (!res.ok) throw await refusal(res);
  return (await res.json()) as ClearReport;
}

/**
 * What Profile > Export Data saves: the account, its profile, the venues it owns and, where its role may export
 * event logs, the full record of every event it owns. Fails rather than leave a part out.
 */
export async function exportAccountData(user: ServiceUser, withEvents: boolean): Promise<{ fileName: string; json: string }> {
  const owned = [{ field: 'userId', op: '==' as const, value: user.uid }];
  const [profile, venues, events] = await Promise.all([
    dbService.getDocument<Record<string, unknown>>('users', user.uid),
    dbService.queryCollection<Record<string, unknown>>('venues', owned),
    withEvents ? dbService.queryCollection<Event>('events', owned) : [],
  ]);
  const records: unknown[] = [];
  // One at a time: a record can be several reads and some megabytes.
  for (const e of events) records.push(JSON.parse((await exportEventRecord(e.id, user.email ?? user.uid)).json));
  const exportedAt = new Date().toISOString();
  void auditLog.record({ action: 'account.export', detail: `${records.length} events, ${venues.length} venues` });
  const data = {
    format: 'crowdcad.account-data',
    version: 1,
    exportedAt,
    user,
    profile: profile.data ?? null,
    venues: venues.map((v) => ({ ...v.data, id: v.id })),
    ...(withEvents ? { events: records } : { eventsLeftOut: 'This role may not export event logs.' }),
  };
  return { fileName: `CrowdCAD_Data_${exportedAt.slice(0, 10)}.json`, json: JSON.stringify(data, null, 2) };
}

/** Places or releases a legal hold (the event's owner or an admin). Recorded in the audit log. */
export async function setLegalHold(event: Pick<Event, 'id' | 'name'>, on: boolean, by: string): Promise<void> {
  await dbService.updateDocument('events', event.id, on ? { legalHold: true, legalHoldAt: Date.now(), legalHoldBy: by } : { legalHold: false });
  void auditLog.record({ action: on ? 'event.hold' : 'event.release', eventId: event.id, target: event.name });
}

/** The retention purge (admins): with `dryRun`, only what it would delete. */
export async function runRetentionPurge(dryRun: boolean): Promise<PurgeReport> {
  const res = await callRecords({ action: 'purge', dryRun });
  if (!res.ok) throw await refusal(res);
  return (await res.json()) as PurgeReport;
}

/** Live retention setting; `onChange` gets "off" when the record is missing or unreadable. */
export function subscribeRecordSettings(onChange: (settings: RecordSettings) => void): Unsubscribe {
  return dbService.subscribeToDocument(
    SETTINGS_COLLECTION,
    RECORD_SETTINGS_ID,
    (snap) => onChange(parseRecordSettings(snap.exists ? snap.data : null)),
    () => onChange({ ...DEFAULT_RECORD_SETTINGS }),
  );
}

/** Saves the retention setting (admins only) and records the change in the audit log. */
export async function saveRecordSettings(next: RecordSettings, previous: RecordSettings): Promise<void> {
  const clean = parseRecordSettings({ value: next });
  await dbService.setDocument(SETTINGS_COLLECTION, RECORD_SETTINGS_ID, { key: RECORD_SETTINGS_KEY, value: clean });
  if (clean.deleteEndedAfterDays !== previous.deleteEndedAfterDays) {
    void auditLog.record({ action: 'settings.change', target: 'records.retention', detail: describeRetention(clean.deleteEndedAfterDays) });
  }
}
