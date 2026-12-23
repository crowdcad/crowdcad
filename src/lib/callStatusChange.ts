/**
 * A status picked for a unit on a call's own row (On Scene, Delivered, Refusal...), as the board makes it: the call's
 * status and log line, who is still on it, and the units and equipment it frees when it closes. Pure, so anything that
 * works a call makes exactly the board's change.
 */
import type { Call, Event, Staff, Supervisor } from '@/app/types';
import { getClinicName, getEventClinics, RESOLVED_CALL_STATUSES } from '@/lib/clinics';
import { hhmmOf } from '@/lib/clock';
import {
  findUnit,
  handOffEquipment,
  pickUpEquipment,
  releaseEquipment,
  RETRIEVING_EQ,
  unPickUpEquipment,
  type CustodyActor,
  type Fleet,
} from '@/lib/equipmentCustody';

/**
 * Statuses that fully close a call: any one of these on any one team closes it for everyone, so every other
 * team, supervisor and piece of equipment on it goes back to post, not just the team that reported it.
 */
export const RESOLVING_STATUSES = ['Delivered', 'Refusal', 'NMM', 'Treat and Release', 'Unable to Locate', 'Rolled from Scene'];

export interface CallStatusChange {
  callId: string;
  team: string;
  status: string;
  now: number;
  /** For Transporting and Delivered: the destination clinic. */
  clinicId?: string;
  /** For Rolled from Scene: the ambulance's unit number. */
  transportUnit?: string;
  custodyBy?: CustodyActor;
  /** Each unit's status on this call before the change. Defaults to the units' own statuses. */
  teamStatuses?: Record<string, string>;
}

/** The event fields the change touches, or null when the call isn't there. */
export function callStatusChange(
  event: Event,
  { callId, team, status: newStatus, now, clinicId, transportUnit, custodyBy = 'status', teamStatuses }: CallStatusChange,
): Partial<Pick<Event, 'calls' | 'staff' | 'supervisor' | 'eventEquipment'>> | null {
  const call = event.calls?.find((c) => c.id === callId);
  if (!call) return null;

  const hhmm = hhmmOf(now);
  const statuses = teamStatuses ?? Object.fromEntries((call.assignedTeam || []).map((name) => [name, findUnit(event, name)?.status ?? '']));
  const resolvedClinicId = clinicId ?? call.clinicId ?? (event.clinics?.[0]?.id || 'clinic');
  const destination = ['Transporting', 'Delivered'].includes(newStatus) ? getClinicName(getEventClinics(event.clinics), resolvedClinicId) : undefined;
  const equipmentNames = (event.eventEquipment || []).filter((eq) => eq.assignedTeam === team).map((eq) => eq.name);

  let logMessage: string;
  if (newStatus === 'Transporting') {
    logMessage = `${hhmm} - ${team} transporting to ${destination || 'clinic'}`;
  } else if (newStatus === 'Rolled from Scene') {
    logMessage = `${hhmm} - ${team} Transferred to ambulance${transportUnit ? `, unit #: ${transportUnit}` : ''}`;
  } else if (newStatus === 'Delivered Eq' || newStatus === 'En Route Eq') {
    // Names the actual equipment item(s) instead of the generic "Eq"
    // suffix shown in the pill/dropdown (see equipmenttypeicon.tsx).
    const verb = newStatus === 'Delivered Eq' ? 'Delivered' : 'En Route';
    logMessage = `${hhmm} - ${team} ${verb}${equipmentNames.length ? ` ${equipmentNames.join(', ')}` : ''}`;
  } else {
    // "at <location>" gives the log entry real context (which call this
    // status change belongs to) without needing a separate call reference.
    logMessage = `${hhmm} - ${team} set to ${newStatus} at ${call.location}${destination ? ` (${destination})` : ''}`;
  }

  const resolving = RESOLVING_STATUSES.includes(newStatus);
  // Every other team still on the call when it closes, released with the acting team.
  const otherAssignedTeams = resolving ? (call.assignedTeam || []).filter((t) => t !== team) : [];
  const supervisorsOnCall = resolving ? (event.supervisor || []).filter((s) => call.assignedTeam?.includes(s.team)) : [];

  const updatedCall = changedCall();
  const calls = event.calls.map((c) => (c.id === callId ? updatedCall : c));

  function changedCall(): Call {
    const c = call!;
    let callStatus = c.status;
    let assignedTeam = c.assignedTeam || [];
    let equipmentTeams = c.equipmentTeams || [];
    const detachedTeams = [...(c.detachedTeams || [])];
    const recorded = (name: string) => detachedTeams.some((t) => t.team === name);
    // What the unit was doing and where, so a revert can restore it.
    const previousLocation = findUnit(event, team)?.location;

    if (newStatus === 'Delivered Eq') {
      assignedTeam = assignedTeam.filter((t) => t !== team);
      equipmentTeams = equipmentTeams.filter((t) => t !== team);
      if (!recorded(team)) {
        detachedTeams.push({ team, reason: 'Delivered Eq', kind: 'equipment', previousStatus: statuses[team] || 'En Route Eq', previousLocation, equipmentNames });
      }
    } else if (resolving || newStatus === 'Detached' || newStatus === 'Delivering') {
      // A closing status clears every team on the call at once, not just the one that reported it.
      assignedTeam = resolving ? [] : assignedTeam.filter((t) => t !== team);
      equipmentTeams = resolving ? [] : equipmentTeams.filter((t) => t !== team);
      if (!recorded(team)) {
        detachedTeams.push({ team, reason: newStatus, kind: 'team', previousStatus: statuses[team] || 'En Route', previousLocation });
      }
      otherAssignedTeams.forEach((name) => {
        if (recorded(name)) return;
        const unit = findUnit(event, name);
        detachedTeams.push({
          team: name,
          reason: 'Auto-detached',
          kind: c.equipmentTeams?.includes(name) ? 'equipment' : 'team',
          previousStatus: unit?.status,
          previousLocation: unit?.location,
        });
      });

      if (assignedTeam.length === 0) {
        callStatus = ['Delivered', 'NMM', 'Treat and Release', 'Unable to Locate', 'Refusal'].includes(newStatus) ? newStatus : 'Resolved';
      } else {
        // The furthest along of the teams still on it.
        const remaining = Object.entries(statuses).filter(([name]) => assignedTeam.includes(name)).map(([, status]) => status);
        callStatus = ['Transporting', 'On Scene', 'En Route'].find((s) => remaining.includes(s)) ?? callStatus;
      }
    } else if (['On Scene', 'Transporting', 'Pending Transport'].includes(newStatus)) {
      callStatus = newStatus;
    }

    return {
      ...c,
      status: callStatus,
      clinic: callStatus === 'Delivered' ? true : (c.clinic ?? false),
      clinicId: resolvedClinicId,
      log: [...(c.log || []), { timestamp: now, message: logMessage }],
      assignedTeam,
      equipmentTeams,
      detachedTeams,
      // Pin only matters while a call is active — once it resolves, drop it
      // so it doesn't carry over if the call is ever re-opened as a fresh pin.
      pin: RESOLVED_CALL_STATUSES.includes(callStatus) ? false : c.pin,
      ...(newStatus === 'Rolled from Scene' && transportUnit ? { transportUnit } : {}),
    };
  }

  // The acting unit's own status and location (a team, or a supervisor running equipment).
  const acting = <U extends Staff | Supervisor>(u: U): U => {
    if (newStatus === 'Delivered' || newStatus === 'In Clinic') return { ...u, status: 'In Clinic', location: 'Clinic' };
    if (resolving || newStatus === 'Delivered Eq' || newStatus === 'Detached') return { ...u, status: 'Available', location: u.originalPost || 'Unknown' };
    if (['En Route', 'On Scene', 'Transporting', 'Pending Transport', 'En Route Eq', 'Assisting'].includes(newStatus)) return { ...u, status: newStatus, location: call.location };
    return { ...u, status: newStatus };
  };
  // Released with the call: the call is closed for everyone on it, whoever reported it.
  const released = <U extends Staff | Supervisor>(u: U, post: string): U => ({
    ...u,
    status: 'Available',
    location: post,
    log: [...(u.log || []), { timestamp: now, message: `${hhmm} - auto-detached from completed call, status set to Available at ${post}` }],
  });

  let staff = (event.staff || []).map((t) => (t.team === team ? acting(t) : otherAssignedTeams.includes(t.team) ? released(t, t.originalPost || 'Unknown') : t));
  let supervisor = event.supervisor?.map((s) => {
    const next = supervisorsOnCall.includes(s) ? released(s, 'Roaming') : s;
    // A supervisor running equipment changes its own status here too.
    return s.team === team ? acting(next) : next;
  });

  // Equipment custody (equipmentCustody.ts): what the units on this call
  // fetch, carry, hand off or bring back follows their statuses.
  let eventEquipment = event.eventEquipment;
  if (eventEquipment?.length) {
    let fleet: Fleet = { eventEquipment, staff, supervisor: supervisor || [] };
    if (newStatus === 'En Route Eq' || newStatus === 'Assisting') {
      fleet = pickUpEquipment(fleet, event, team, now, custodyBy);
    } else if (newStatus === RETRIEVING_EQ) {
      fleet = unPickUpEquipment(fleet, event, team, now);
    } else if (newStatus === 'Delivered Eq') {
      // Left with the care team: the first unit on the call that isn't running equipment.
      const careTeam = updatedCall.assignedTeam.find((u) => !updatedCall.equipmentTeams?.includes(u)) ?? null;
      fleet = handOffEquipment(fleet, event, team, careTeam, call.location, now);
    } else if (resolving || newStatus === 'Detached') {
      // Delivered to a clinic: it stays there. Otherwise the units holding it bring it back.
      fleet = releaseEquipment(fleet, event, [team, ...otherAssignedTeams], now, newStatus === 'Delivered' ? destination || 'Clinic' : undefined);
    }
    ({ eventEquipment, staff } = fleet);
    supervisor = fleet.supervisor;
  }

  return { calls, staff, ...(supervisor && { supervisor }), ...(eventEquipment && { eventEquipment }) };
}
