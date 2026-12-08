import { describe, expect, it } from 'vitest';
import type { Event } from '@/app/types';
import { applyPatch, diffEvent, patched } from './eventPatch';
import { isConnectionError, withPending } from './dispatchOutbox';

const base = (over: Partial<Event> = {}): Event =>
  ({
    id: 'e',
    name: 'Fest',
    date: '2026-12-06',
    staff: [{ id: 't1', team: 'Medic 1', status: 'Available', location: 'Post A', log: [] }],
    supervisor: [],
    calls: [{ id: 'c1', order: 1, status: 'Pending', location: 'Gate 2', assignedTeam: [], chiefComplaint: 'CP', log: [{ timestamp: 1, message: '0900 - Call created' }] }],
    postAssignments: { '0900': { 'Post A': 'Medic 1' } },
    eventLog: [],
    ...over,
  }) as unknown as Event;

describe('diffEvent and applyPatch', () => {
  it('replays an offline change on top of what another dispatcher did meanwhile', () => {
    const before = base();
    // Offline here: assign Medic 1 to call 1, log it, and add a new call.
    const mine: Event = {
      ...before,
      calls: [
        { ...before.calls[0], assignedTeam: ['Medic 1'], status: 'Assigned', log: [...before.calls[0].log!, { timestamp: 2, message: '0901 - Medic 1 assigned' }] },
        { id: 'c2', order: 2, status: 'Pending', location: 'Sec 112', assignedTeam: [], chiefComplaint: 'fall', log: [] },
      ],
      staff: [{ ...before.staff[0], status: 'On Call' }],
    };
    const ops = diffEvent(before, mine);

    // Meanwhile on the server: someone added call 3, a note on call 1, and moved Medic 1's post.
    const server: Event = {
      ...before,
      calls: [
        { ...before.calls[0], notes: 'near the stairs', log: [...before.calls[0].log!, { timestamp: 3, message: '0902 - note' }] },
        { id: 'c3', order: 3, status: 'Pending', location: 'Lot B', assignedTeam: [], chiefComplaint: 'dizzy', log: [] },
      ],
      staff: [{ ...before.staff[0], location: 'Post B' }],
    };
    const result = patched(server, ops);

    expect(result.calls.map((c) => c.id)).toEqual(['c1', 'c3', 'c2']);
    expect(result.calls[0]).toMatchObject({ assignedTeam: ['Medic 1'], status: 'Assigned', notes: 'near the stairs' });
    expect(result.calls[0].log!.map((l) => l.timestamp)).toEqual([1, 3, 2]);
    expect(result.staff[0]).toMatchObject({ status: 'On Call', location: 'Post B' });
  });

  it('is safe to apply twice', () => {
    const before = base();
    const after: Event = { ...before, calls: [...before.calls, { id: 'c2', order: 2, status: 'Pending', location: '', assignedTeam: [], chiefComplaint: 'x', log: [] }], eventLog: [{ timestamp: 5, message: '0905 - radio check' }] };
    const ops = diffEvent(before, after);
    const once = patched(before, ops);
    expect(patched(once, ops)).toEqual(once);
  });

  it('merges schedule cells one by one and removes what was removed', () => {
    const before = base();
    const after: Event = { ...before, postAssignments: { '0900': { 'Post A': 'Medic 1', 'Post B': 'Medic 2' } }, staff: [] };
    const ops = diffEvent(before, after);
    expect(ops).toEqual(
      expect.arrayContaining([
        { op: 'path', path: ['postAssignments', '0900', 'Post B'], value: 'Medic 2' },
        { op: 'remove', key: 'staff', id: 't1' },
      ])
    );
    const server = base({ postAssignments: { '0900': { 'Post A': 'Medic 1' }, '1000': { 'Post A': 'Medic 3' } } });
    expect(applyPatch(server, ops).postAssignments).toEqual({ '0900': { 'Post A': 'Medic 1', 'Post B': 'Medic 2' }, '1000': { 'Post A': 'Medic 3' } });
  });

  it('leaves alone a call someone else deleted', () => {
    const before = base();
    const ops = diffEvent(before, { ...before, calls: [{ ...before.calls[0], status: 'Resolved' }] });
    expect(patched(base({ calls: [] }), ops).calls).toEqual([]);
  });

  it('shows pending changes over a newer snapshot', () => {
    const before = base();
    const ops = diffEvent(before, { ...before, name: 'Fest (night)' });
    expect(withPending(base({ manualSurgeActive: true }), [{ id: 'x', createdAt: 0, ops }])).toMatchObject({ name: 'Fest (night)', manualSurgeActive: true });
  });
});

describe('isConnectionError', () => {
  it('tells an unreachable server from a refusal', () => {
    expect(isConnectionError({ code: 'unavailable', message: 'x' })).toBe(true);
    expect(isConnectionError({ code: 'failed-precondition', message: 'Failed to get document because the client is offline.' })).toBe(true);
    expect(isConnectionError({ name: 'OfflineTimeout', message: 'Timed out' })).toBe(true);
    expect(isConnectionError({ code: 'permission-denied', message: 'Missing or insufficient permissions.' })).toBe(false);
    expect(isConnectionError(new Error('EVENT_ENDED'))).toBe(false);
  });
});
