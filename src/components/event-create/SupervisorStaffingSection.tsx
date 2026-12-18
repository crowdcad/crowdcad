import React from 'react';
import type { Supervisor } from '@/app/types';
import { AddRow, DeleteAction, SettingsBlock, TextAction } from '@/components/settings/blocks';
import { memberLabel, memberName, type RosterPerson } from '@/lib/roster';

/** The supervisor's "Name (license)"; just "(license)" when no separate name was given (the call sign is the name). */
function personLabel(supervisor: Supervisor, roster: RosterPerson[]): string {
  if (!supervisor.member) return '';
  const label = memberLabel(supervisor.member, roster);
  const name = memberName(supervisor.member);
  return name === supervisor.team ? label.slice(name.length).trim() : label;
}

type Props = {
  supervisors: Supervisor[];
  onDeleteSupervisor: (idx: number) => void;
  onAddSupervisor: () => void;
  onUploadCSV: () => void;
  /** For each supervisor's licensure when it isn't stored with the name. */
  roster?: RosterPerson[];
};

/** The event's supervisor units as rows, in the same "Name (license)" form as teams. */
export default function SupervisorStaffingSection({ supervisors, onDeleteSupervisor, onAddSupervisor, onUploadCSV, roster = [] }: Props) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <SettingsBlock
        title={
          <>
            Supervisors <span className="font-mono text-sm font-normal text-surface-faint">{supervisors.length || ''}</span>
          </>
        }
        action={<TextAction onClick={onUploadCSV}>Upload CSV</TextAction>}
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {supervisors.map((supervisor, idx) => (
          <div key={supervisor.id ?? idx} className="flex items-center gap-4 border-b border-surface-liner/60 py-1.5" data-testid="setup-supervisor-row">
            <span className="w-20 shrink-0 truncate font-medium text-surface-light">{supervisor.team}</span>
            <span className="min-w-0 flex-1 text-sm text-surface-light/85">{personLabel(supervisor, roster)}</span>
            <DeleteAction onClick={() => onDeleteSupervisor(idx)} aria-label={`Delete ${supervisor.team}`} data-testid="delete-supervisor" />
          </div>
        ))}
        <AddRow onClick={onAddSupervisor} aria-label="Add Supervisor">
          Add supervisor
        </AddRow>
      </div>
    </div>
  );
}
