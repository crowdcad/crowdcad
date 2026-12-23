/** Sending a team to an open call and taking a unit off one, as the board does. Pure (see callStatusChange.ts). */
import type { Call, Event, Staff, Supervisor } from '@/app/types';
import { withPendingSuffix } from '@/lib/callTiming';
import { hhmmOf } from '@/lib/clock';
import { findUnit, fleetOf, releaseEquipment } from '@/lib/equipmentCustody';

export interface CallTeamChange {
  callId: string;
  team: string;
  now: number;
  /** The call's number as the board shows it, for the unit's log. */
  callNumber: number | string | undefined;
}

/** Equipment keeps its holder: adding a care team doesn't take it from the unit running it. */
export function addTeamToCall(event: Event, { callId, team, now, callNumber }: CallTeamChange): Partial<Pick<Event, 'calls' | 'staff'>> | null {
  const call = event.calls.find((c) => c.id === callId);
  if (!call) return null;
  const hhmm = hhmmOf(now);
  const updated: Call = {
    ...call,
    assignedTeam: [...(call.assignedTeam || []), team],
    status: 'Assigned',
    log: [...(call.log || []), { timestamp: now, message: withPendingSuffix(`${hhmm} - ${team} assigned and en route.`, call, new Date(now)) }],
  };
  return {
    calls: event.calls.map((c) => (c.id === callId ? updated : c)),
    staff: event.staff.map((t) =>
      t.team !== team
        ? t
        : {
            ...t,
            status: 'En Route',
            location: call.location,
            originalPost: t.location || 'Unknown',
            log: [...(t.log || []), { timestamp: now, message: `${hhmm} - responding to call #${callNumber} (${callId})` }],
          },
    ),
  };
}

/** A team or a supervisor (e.g. one sent to bring equipment). */
export function removeTeamFromCall(event: Event, { callId, team, now, callNumber }: CallTeamChange): Partial<Pick<Event, 'calls' | 'staff' | 'supervisor' | 'eventEquipment'>> | null {
  const call = (event.calls || []).find((c) => c.id === callId);
  if (!call || !findUnit(event, team)) return null;
  const hhmm = hhmmOf(now);
  const updated: Call = {
    ...call,
    assignedTeam: (call.assignedTeam || []).filter((t) => t !== team),
    equipmentTeams: (call.equipmentTeams || []).filter((t) => t !== team),
    status: (call.assignedTeam || []).length <= 1 ? 'Pending' : call.status,
    log: [...(call.log || []), { timestamp: now, message: `${hhmm} - ${team} detached from call.` }],
  };
  const detach = <U extends Staff | Supervisor>(u: U): U =>
    u.team !== team
      ? u
      : { ...u, status: 'Available', log: [...(u.log || []), { timestamp: now, message: `${hhmm} - detached from call #${callNumber} (${callId}); back to post at ${u.location}` }] };
  // Equipment it hadn't picked up stays put; anything it has, it brings back ('Returning Eq').
  const fleet = releaseEquipment({ ...fleetOf(event), staff: (event.staff || []).map(detach), supervisor: (event.supervisor || []).map(detach) }, event, [team], now);
  return { calls: event.calls.map((c) => (c.id === callId ? updated : c)), staff: fleet.staff, supervisor: fleet.supervisor, eventEquipment: fleet.eventEquipment };
}
