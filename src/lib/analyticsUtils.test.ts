import { describe, expect, it } from 'vitest';
import type { Call, Event, Staff } from '@/app/types';
import { deriveTeamStatusSegments, teamStatusBreakdown } from './analyticsUtils';
import { newCall } from './newCall';
import { teamStatusChange } from './teamStatusChange';

const T0 = new Date(2026, 11, 20, 18, 0).getTime();
const min = (m: number) => T0 + m * 60_000;
type Line = [number, string];
const log = (lines: Line[]) => lines.map(([m, message]) => ({ timestamp: min(m), message: `1800 - ${message}` }));
const team = (name: string, lines: Line[] = []): Staff => ({ team: name, location: 'Gate A', status: 'Available', members: [], log: log(lines) });
const call = (lines: Line[]): Call => ({ id: 'c', order: 1, status: 'Resolved', location: 'Gate A', assignedTeam: [], chiefComplaint: '', log: log(lines) }) as Call;
const read = (t: Staff, calls: Call[] = []) => deriveTeamStatusSegments(t, min(0), min(60), calls).map((s) => [s.status, (s.start - T0) / 60_000, (s.end - T0) / 60_000]);

describe('deriveTeamStatusSegments', () => {
  it('frees a team when its call closes from the call’s own row', () => {
    const t = team('A', [[10, 'responding to call #1 (c)']]);
    const c = call([[9, 'Call created, location: Gate A'], [10, 'A assigned and en route.'], [15, 'A set to On Scene at Gate A'], [30, 'A set to Refusal at Gate A']]);
    expect(read(t, [c])).toEqual([['Available', 0, 10], ['En Route', 10, 15], ['On Scene', 15, 30], ['Available', 30, 60]]);
  });

  it('counts a delivery to a clinic and breaks', () => {
    const t = team('A', [[5, 'responding to call #1'], [40, 'A set to On Break'], [50, 'A set to Available']]);
    const c = call([[20, 'A transporting to First Aid'], [25, 'A set to Delivered at Gate A (First Aid)']]);
    expect(read(t, [c]).slice(1)).toEqual([['En Route', 5, 20], ['Transporting', 20, 25], ['In Clinic', 25, 40], ['On Break', 40, 50], ['Available', 50, 60]]);
  });

  it('starts a team on break when its first change is to Available', () => {
    expect(read(team('A', [[10, 'A set to Available']]))).toEqual([['On Break', 0, 10], ['Available', 10, 60]]);
  });

  it('tells teams apart when one name starts with another', () => {
    const c = call([[10, 'Medic 12 set to On Scene at Gate A'], [11, 'Call created, location: Gate A, assigned to Medic 12']]);
    expect(read(team('Medic 1'), [c])).toEqual([['Available', 0, 60]]);
    expect(read(team('Medic 12'), [c])[1][0]).toBe('On Scene');
  });

  it('reads equipment runs, older wording, MCI lines and a renamed team', () => {
    expect(read(team('A', [[10, 'retrieving AED from Staging for call #2'], [20, 'returning AED to Staging'], [30, 'no equipment left to return, status set to Available']])).map((s) => s[0])).toEqual(['Available', 'Retrieving Eq', 'Returning Eq', 'Available']);
    expect(read(team('A', [[10, 'status changed to Unavailable'], [20, 'status changed to Available (MCI ended)']])).map((s) => s[0])).toEqual(['Available', 'Unavailable', 'Available']);
    expect(read(team('A', [[10, 'auto-detached from completed call, status set to Available at Gate at Main']])).at(-1)![0]).toBe('Available');
  });

  it('ignores lines that change nothing', () => {
    expect(read(team('A', [[10, 'post changed to Gate B']]))).toEqual([['Available', 0, 60]]);
  });

  it('reads what the shared board functions write', () => {
    let event = { calls: [], staff: [team('A'), team('B')], supervisor: [], clinics: [] } as unknown as Event;
    event = { ...event, ...newCall(event, { location: 'Stage', assignedTeam: 'A' }, min(5)).patch };
    event = { ...event, ...teamStatusChange(event, 'A', 'On Scene', { now: min(9) }) };
    event = { ...event, ...teamStatusChange(event, 'A', 'Transporting', { now: min(20) }) };
    event = { ...event, ...teamStatusChange(event, 'B', 'On Break', { now: min(30) }) };
    expect(read(event.staff[0], event.calls)).toEqual([['Available', 0, 5], ['En Route', 5, 9], ['On Scene', 9, 20], ['Transporting', 20, 60]]);
    expect(teamStatusBreakdown(event, min(0), min(60)).length).toBeGreaterThan(0);
  });
});
