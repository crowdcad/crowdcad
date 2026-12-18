import React from 'react';
import type { Staff } from '@/app/types';
import TutorialTip from '@/components/ui/TutorialTip';
import { AddRow, DeleteAction, EditAction, SettingsBlock, TextAction } from '@/components/settings/blocks';
import { memberLabel, type RosterPerson } from '@/lib/roster';

type Props = {
  staff: Staff[];
  onDeleteTeam: (idx: number) => void;
  onEditTeam: (idx: number) => void;
  onAddTeam: () => void;
  onUploadCSV: () => void;
  /** For each member's licensure when it isn't stored with the name. */
  roster?: RosterPerson[];
  /** A tutorial callout pointing at Add team (Lite mode), shown until the first team exists. */
  addTeamHint?: string;
};

/** The event's teams as rows: name, then its members as "Name (license)", comma separated. Add team at the end. */
export default function TeamStaffingSection({ staff, onDeleteTeam, onEditTeam, onAddTeam, onUploadCSV, roster = [], addTeamHint }: Props) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <SettingsBlock
        title={
          <>
            Teams <span className="font-mono text-sm font-normal text-surface-faint">{staff.length || ''}</span>
          </>
        }
        action={<TextAction onClick={onUploadCSV}>Upload CSV</TextAction>}
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {staff.map((team, idx) => (
          <div key={team.id ?? idx} className="flex items-center gap-4 border-b border-surface-liner/60 py-1.5" data-testid="setup-team-row">
            <span className="w-28 shrink-0 truncate font-medium text-surface-light">{team.team}</span>
            <span className="min-w-0 flex-1 text-sm text-surface-light/85">
              {team.members.length ? team.members.map((m) => memberLabel(m, roster)).join(', ') : <span className="text-surface-faint">No members</span>}
            </span>
            <span className="flex shrink-0 gap-1">
              <EditAction onClick={() => onEditTeam(idx)} aria-label={`Edit ${team.team}`} data-testid="edit-team" />
              <DeleteAction onClick={() => onDeleteTeam(idx)} aria-label={`Delete ${team.team}`} data-testid="delete-team" />
            </span>
          </div>
        ))}
        <div className="relative">
          <AddRow onClick={onAddTeam} data-testid="add-team-button">
            Add team
          </AddRow>
          {addTeamHint && staff.length === 0 && (
            <TutorialTip className="left-0 top-full mt-2 w-[240px]" arrowClassName="left-6">
              {addTeamHint}
            </TutorialTip>
          )}
        </div>
      </div>
    </div>
  );
}
