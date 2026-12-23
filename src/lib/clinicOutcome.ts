/** A clinic patient's outcome, as the clinic's rows and cards set it. Pure (see callStatusChange.ts). */
import type { Call, ClinicOutcome } from '@/app/types';
import { isClinicCallResolved } from '@/lib/clinics';
import { hhmmOf } from '@/lib/clock';

/** Any outcome but Transported, which asks for the ambulance first (`clinicTransport`). 'In Clinic' clears it. */
export function clinicOutcomeChange(call: Call, outcome: string, now: number): Call {
  const back = outcome === 'In Clinic';
  const updated: Call = {
    ...call,
    outcome: back ? undefined : (outcome as ClinicOutcome),
    transportUnit: back ? undefined : call.transportUnit,
    log: [...(call.log || []), { timestamp: now, message: `${hhmmOf(now)} - Clinic Status: ${outcome}` }],
  };
  // Pin only matters while a clinic call is still active/unresolved.
  return { ...updated, pin: isClinicCallResolved(updated) ? false : updated.pin };
}

/** Transported by ambulance from the clinic, with the ambulance's unit number when it's known. */
export function clinicTransport(call: Call, unit: string, now: number): Call {
  return {
    ...call,
    outcome: 'Transported',
    transportUnit: unit || undefined,
    pin: false, // 'Transported' is always a terminal clinic outcome
    log: [...(call.log || []), { timestamp: now, message: `${hhmmOf(now)} - Transferred to ambulance${unit ? `, unit #: ${unit}` : ''}` }],
  };
}
