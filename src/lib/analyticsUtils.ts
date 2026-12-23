import { Call, Event, Staff } from '@/app/types';
import { getLastActivityTimestamp, getScheduleBounds } from './eventStatus';
import { stripLogTime } from './eventLog';

const TWO_HOURS = 2 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const TEN_MINUTES = 10 * 60 * 1000;

const AVAILABLE = 'Available';
const ON_BREAK = 'On Break';
const IN_CLINIC = 'In Clinic';
/** An MCI's off-duty status: not on a call, so it counts with breaks. */
const UNAVAILABLE = 'Unavailable';

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * The reporting window used for the summary page's charts and stats.
 *
 * Start: the later of the event's designated start (event setup's From,
 * now mandatory on new events — `scheduleStart`/`postingStart`/`startTime`/
 * `start`, earliest of whichever are present) and when the event was
 * actually initialized (`createdAt`). An event created ahead of its own
 * start time has no real data before that start, so the window doesn't
 * waste space on it; an event created (and so actually begun) after its
 * designated start — a late setup — starts the window there instead, since
 * nothing happened before that either.
 *
 * End: the most recent real dispatch activity (`getLastActivityTimestamp`)
 * — not the designated end or any "still running" backstop — so checking an
 * event's summary (or its designated end) early doesn't stretch the chart
 * out to cover dead time nothing has happened in yet.
 *
 * Events created before scheduleStart/End existed, with neither field nor
 * any recorded activity, fall back to a padded window derived from the
 * earliest/latest call log timestamp, so old data doesn't just disappear.
 */
export function getScheduleWindow(event: Event): { start: number; end: number } {
  const getNum = (v: unknown): number | undefined => {
    // 0 is PocketBase's unset number, not 1970.
    if (typeof v === 'number') return v > 0 ? v : undefined;
    if (typeof v === 'string') {
      const parsed = Date.parse(v);
      return Number.isNaN(parsed) ? undefined : parsed;
    }
    return undefined;
  };

  const startFields = ['postingStart', 'scheduleStart', 'startTime', 'start'];

  // scheduleStart as corrected for events saved a day off (getScheduleBounds).
  const scheduleStart = getScheduleBounds(event).start ?? undefined;
  const starts = startFields
    .map((k) => (k === 'scheduleStart' ? scheduleStart : getNum(event[k as keyof Event])))
    .filter((v): v is number => v !== undefined);

  const designatedStart = starts.length ? Math.min(...starts) : undefined;
  const createdAt = getNum(event.createdAt);

  const start =
    designatedStart !== undefined && createdAt !== undefined
      ? Math.max(designatedStart, createdAt)
      : designatedStart ?? createdAt;

  const lastActivity = getLastActivityTimestamp(event);

  if (start !== undefined && lastActivity !== null) {
    return { start, end: Math.max(lastActivity, start) };
  }

  let minTs = Number.POSITIVE_INFINITY;
  let maxTs = Number.NEGATIVE_INFINITY;
  for (const call of event.calls || []) {
    for (const entry of call.log || []) {
      if (typeof entry.timestamp === 'number') {
        if (entry.timestamp < minTs) minTs = entry.timestamp;
        if (entry.timestamp > maxTs) maxTs = entry.timestamp;
      }
    }
  }

  const derivedStart = Number.isFinite(minTs) ? minTs : Date.now();
  const derivedEnd = Number.isFinite(maxTs) ? maxTs : derivedStart + 4 * 60 * 60 * 1000;

  const fallbackStart = (start ?? derivedStart) - TWO_HOURS;
  const fallbackEnd = (lastActivity ?? derivedEnd) + TWO_HOURS;
  return { start: fallbackStart, end: fallbackEnd };
}

export function callsByTeam(event: Event): { team: string; count: number }[] {
  const counts: Record<string, number> = {};
  for (const call of event.calls || []) {
    const assigned = call.assignedTeam ?? [];
    const detached = (call.detachedTeams ?? []).map((d) => d.team);
    const involved = new Set([...assigned, ...detached].filter(Boolean));

    for (const team of involved) counts[team] = (counts[team] ?? 0) + 1;
  }

  return Object.entries(counts).map(([team, count]) => ({ team, count }));
}

/** Statuses a unit can hold, longest first so "En Route Eq" is never read as "En Route". */
const UNIT_STATUSES = [
  'Pending Transport', 'Retrieving Eq', 'Returning Eq', 'Transporting', 'En Route Eq', 'Unavailable', 'In Clinic', 'Available',
  'Treatment', 'Assisting', 'On Break', 'En Route', 'On Scene', 'Triage',
];
/** Ways a team closes a call from its row: it's free again. */
const CLOSING_STATUSES = ['Refusal', 'NMM', 'Treat and Release', 'Unable to Locate', 'Rolled from Scene', 'Detached'];

/** The status at the start of `text` ("On Scene at Gate A, call #4"), else its words up to " at ", "," or "(". */
function leadingStatus(text: string): string {
  const lower = text.trim().toLowerCase();
  const starts = (status: string) => lower.startsWith(status.toLowerCase()) && !/[a-z]/.test(lower.charAt(status.length));
  const known = UNIT_STATUSES.find(starts);
  if (known) return known;
  if (starts('Delivered')) return IN_CLINIC;
  if (CLOSING_STATUSES.some(starts)) return AVAILABLE;
  return text.split(/\s+at\s|,|\(/)[0].replace(/\.$/, '').trim();
}

/** The status a line in a unit's own log implies, or null for one that says nothing about it (post changes, edits). */
function statusFromLogMessage(message: string): string | null {
  const text = stripLogTime(message);
  const setTo = text.match(/(?:status changed to|\bset to)\s+(.+)$/i);
  if (setTo) return leadingStatus(setTo[1]);
  if (/\btransporting to\b/i.test(text)) return 'Transporting';
  if (/^responding to call.* with /i.test(text)) return 'En Route Eq';
  if (/responding to call/i.test(text)) return 'En Route';
  if (/^retrieving .+ from .+ for call/i.test(text)) return 'Retrieving Eq';
  if (/^returning .+ to /i.test(text)) return 'Returning Eq';
  if (/detached from (?:completed )?call|freed from duplicate call/i.test(text)) return AVAILABLE;
  return null;
}

/** The status a line in a call's log implies for the unit called one of `names`, or null when it isn't about it. */
function statusFromCallMessage(message: string, names: string[]): string | null {
  const text = stripLogTime(message);
  if (/^Call created\b/i.test(text)) {
    return names.some((name) => text.endsWith(`, assigned to ${name}`) || text.includes(`, assigned to ${name} (`)) ? 'En Route' : null;
  }
  for (const name of names) {
    if (!text.startsWith(`${name} `)) continue;
    const rest = text.slice(name.length + 1);
    if (/^assigned and en route/i.test(rest) || /^status reverted/i.test(rest)) return 'En Route';
    if (/^set to /i.test(rest)) return leadingStatus(rest.slice(7));
    if (/^transporting to/i.test(rest)) return 'Transporting';
    if (/^En Route\b/.test(rest)) return 'En Route Eq';
    // "Delivered <equipment>" ends an equipment run; the patient's delivery is "set to Delivered".
    if (/^Transferred to ambulance|^Delivered\b|^detached from call/i.test(rest)) return AVAILABLE;
  }
  return null;
}

export type TeamStatusSegment = { status: string; start: number; end: number };

/**
 * Staff only stores a team's *current* status, so this reads its status over
 * time from the logs: its own, and its calls' (`calls`), since a status picked
 * on a call's row (On Scene, Refusal, Delivered) is written only there.
 *
 * Before its first recognized entry a team counts as Available, unless that
 * entry is it being set Available: then it was on break, as setup leaves a new
 * team. This is a best-effort reading, not an authoritative audit trail: a
 * line none of the shapes above match changes nothing.
 */
export function deriveTeamStatusSegments(
  team: Staff,
  windowStart: number,
  windowEnd: number,
  calls: readonly Call[] = []
): TeamStatusSegment[] {
  const own = team.log || [];
  // Call logs keep the name a team had at the time.
  const names = [team.team, ...own.flatMap((e) => e.message?.match(/\(renamed from (.+)\)$/)?.[1] ?? [])];
  const fromCalls = calls.flatMap((call) =>
    (call.log || []).map((entry) => ({ ts: entry.timestamp, status: statusFromCallMessage(entry.message || '', names), own: false }))
  );
  const fromOwn = own.map((entry) => ({ ts: entry.timestamp, status: statusFromLogMessage(entry.message || ''), own: true }));
  // Calls first: for the same moment the team's own line is the later word ("Refusal", then "returning AED").
  const changes = [...fromCalls, ...fromOwn]
    .filter((e): e is { ts: number; status: string; own: boolean } => e.status != null)
    .sort((a, b) => a.ts - b.ts);

  const segments: TeamStatusSegment[] = [];
  let currentStatus = changes[0]?.own && changes[0].status === AVAILABLE ? ON_BREAK : AVAILABLE;
  let segmentStart = windowStart;

  for (const change of changes) {
    if (change.ts <= windowStart) {
      currentStatus = change.status;
      continue;
    }
    if (change.ts >= windowEnd) break;
    if (change.status === currentStatus) continue;
    segments.push({ status: currentStatus, start: segmentStart, end: change.ts });
    currentStatus = change.status;
    segmentStart = change.ts;
  }
  segments.push({ status: currentStatus, start: segmentStart, end: windowEnd });

  return segments.filter((s) => s.end > s.start);
}

export type TeamStatusBreakdown = {
  team: string;
  available: number; // percent of tracked time, 0-100
  onBreak: number;
  inClinic: number;
  onCalls: number;
  calls: number; // count of calls this team was attached to
};

/** Per-team proportion of the event spent Available / On Break / In Clinic / on a call, plus how many calls each team was attached to. */
export function teamStatusBreakdown(
  event: Event,
  windowStart: number,
  windowEnd: number
): TeamStatusBreakdown[] {
  const span = windowEnd - windowStart;
  const callCounts = new Map(callsByTeam(event).map((d) => [d.team, d.count]));
  const pct = (ms: number) => round1(span > 0 ? (ms / span) * 100 : 0);

  return (event.staff || []).map((team) => {
    const totals = { available: 0, onBreak: 0, inClinic: 0, onCalls: 0 };

    for (const seg of deriveTeamStatusSegments(team, windowStart, windowEnd, event.calls)) {
      const duration = seg.end - seg.start;
      if (seg.status === ON_BREAK || seg.status === UNAVAILABLE) totals.onBreak += duration;
      else if (seg.status === IN_CLINIC) totals.inClinic += duration;
      else if (seg.status === AVAILABLE) totals.available += duration;
      else totals.onCalls += duration;
    }

    return {
      team: team.team,
      available: pct(totals.available),
      onBreak: pct(totals.onBreak),
      inClinic: pct(totals.inClinic),
      onCalls: pct(totals.onCalls),
      calls: callCounts.get(team.team) ?? 0,
    };
  });
}

export type AvailabilityPoint = { ts: number; label: string; availability: number; surging: boolean };

export type SurgeInterval = { start: number; end: number };

/**
 * Every surge period this event has had, as closed [start, end) intervals —
 * a currently-open period (no `endedAt` yet, i.e. surge is still active as
 * of viewing) is closed at `windowEnd` so it still renders on a live event's
 * summary instead of being dropped.
 */
export function getSurgeIntervals(event: Event, windowEnd: number): SurgeInterval[] {
  return (event.surgeLog || [])
    .map((period) => ({ start: period.startedAt, end: period.endedAt ?? windowEnd }))
    .filter((interval) => interval.end > interval.start);
}

/**
 * Average percent of teams sitting Available, in 10-minute buckets across
 * the event (six buckets per hour). Every bucket carries an HH:MM label,
 * but bucket boundaries stay hour-aligned (the window is floored/ceiled to
 * the hour) so the chart's x-axis can show a tick only on the hour while
 * still plotting a bar every 10 minutes. `surging` is true for any bucket
 * that overlapped an active surge period at all (see `getSurgeIntervals`).
 */
export function teamAvailabilitySeries(
  event: Event,
  start: number,
  end: number,
  surgeIntervals: SurgeInterval[] = []
): AvailabilityPoint[] {
  const s = Math.floor(start / HOUR) * HOUR;
  const e = Math.ceil(end / HOUR) * HOUR;
  const pad2 = (n: number) => String(n).padStart(2, '0');

  const teams = event.staff || [];
  const teamSegments = teams.map((team) => deriveTeamStatusSegments(team, s, e, event.calls));

  const buckets: AvailabilityPoint[] = [];
  for (let t = s; t <= e; t += TEN_MINUTES) {
    const bucketEnd = t + TEN_MINUTES;
    const bucketDate = new Date(t);
    const label = `${pad2(bucketDate.getHours())}:${pad2(bucketDate.getMinutes())}`;
    const surging = surgeIntervals.some((iv) => iv.start < bucketEnd && iv.end > t);

    if (teams.length === 0) {
      buckets.push({ ts: t, label, availability: 0, surging });
      continue;
    }

    let availableMs = 0;
    for (const segments of teamSegments) {
      for (const seg of segments) {
        if (seg.status !== AVAILABLE) continue;
        const overlap = Math.min(seg.end, bucketEnd) - Math.max(seg.start, t);
        if (overlap > 0) availableMs += overlap;
      }
    }

    const availability = (availableMs / (TEN_MINUTES * teams.length)) * 100;
    buckets.push({ ts: t, label, availability: round1(availability), surging });
  }

  return buckets;
}
