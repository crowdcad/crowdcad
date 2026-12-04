'use client';

import React, { useState } from 'react';
import { Card, CardHeader, CardBody } from '@heroui/react';
import { ChevronDown, ChevronUp } from '@/components/ui/icons';
import DispatchMotionCell from './motioncell';
import { useDispatchTerms } from '@/lib/dispatchVocabulary/context';
import { useMMSS } from '@/hooks/useMMSS';
import {
  type TeamCardProps,
  useTeamStatusModel,
  TeamControlsRow,
  TeamExtensionActions,
  TeamActionsMenu,
  TeamMemberList,
  TeamExtensionFields,
  TeamPostSchedule,
  TeamActivityLog,
  TeamCarrying,
  TeamExtensionChips,
} from './teamcardparts';

// Standard team card: name + timer header, status/location controls always
// visible, members and activity log revealed on expand. See
// teamcard-condensed.tsx for the compact layout; shared pieces live in
// teamcardparts.tsx.
export default function TeamCard(props: TeamCardProps) {
  const { staff, event, sinceMs, onStatusChange, onLocationChange, updateEvent, locationTracked, canLocateOnMap, onViewOnMap, onPostAssignment } = props;
  const { t } = useDispatchTerms();
  const [expanded, setExpanded] = useState(false);
  const timer = useMMSS(sinceMs);
  const model = useTeamStatusModel(staff, event);

  return (
    <Card
      // Closed cards are transparent/sharp; open cards retain active dark shell.
      className={`dispatch-shell-card ${expanded ? 'dispatch-shell-card--open' : ''} w-full border-0 transition-colors duration-200 ${expanded ? 'rounded-lg bg-surface-deep shadow-sm' : 'rounded-none bg-transparent shadow-none hover:bg-surface-deep'}`}
      data-testid={`team-card-${staff.team}`}
    >
      {/* HEADER (click to toggle). Not a <button>, so no nested <button> issues */}
      <CardHeader
        onClick={() => setExpanded(v => !v)}
        className="relative flex items-center justify-between gap-3 px-4 py-3 cursor-pointer select-none"
      >
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <div className="text-[15px] sm:text-base font-semibold text-surface-light truncate">
              {staff.team}
            </div>
            {/* The phone first, then what the unit carries. */}
            <TeamExtensionChips staff={staff} event={event} compact />
            <TeamCarrying staff={staff} event={event} />
          </div>
        </div>

        <div className="absolute top-0 right-0 pt-3 pr-3 flex items-center gap-2 box-content h-6">
          <div className="text-surface-light/70">
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </div>
          <TeamExtensionActions staff={staff} event={event} />
          <div className="ui-timer text-sm sm:text-[15px] font-semibold text-surface-light">
            {timer}
          </div>
          <TeamActionsMenu {...props} />
        </div>
      </CardHeader>

      <CardBody className="px-4 pb-3 pt-0">
        <TeamControlsRow
          staff={staff}
          event={event}
          model={model}
          onStatusChange={onStatusChange}
          onLocationChange={onLocationChange}
          locationTracked={locationTracked}
          canLocateOnMap={canLocateOnMap}
          onViewOnMap={onViewOnMap}
        />

        <DispatchMotionCell isOpen={expanded} animate={true} className="mt-3" overflowVisibleWhenOpen>
          <div onClick={e => e.stopPropagation()} aria-hidden={!expanded}>
            {onPostAssignment ? (
              // TAK event with a posting schedule: the team's posts opposite its members (D66).
              <div className="grid grid-cols-2 gap-3 mb-3">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-surface-light mb-1">{t('Team')}</div>
                  <TeamMemberList staff={staff} className="space-y-1" />
                  <TeamExtensionFields staff={staff} labelClassName="text-xs font-bold text-surface-light mb-1" className="mt-3" />
                </div>
                <div className="min-w-0 text-right">
                  <div className="text-xs font-bold text-surface-light mb-1">{t('Post')}</div>
                  <TeamPostSchedule staff={staff} event={event} onPostAssignment={onPostAssignment} className="space-y-1" alignRight />
                </div>
              </div>
            ) : (
              <>
                <div className="text-xs font-bold text-surface-light mb-1">{t('Team')}</div>
                <TeamMemberList staff={staff} className="space-y-1 mb-3" />
                <TeamExtensionFields staff={staff} labelClassName="text-xs font-bold text-surface-light mb-1" className="mb-3" />
              </>
            )}

            <div className="text-xs font-bold text-surface-light mb-1">{t('Activity Log')}</div>
            <TeamActivityLog staff={staff} event={event} updateEvent={updateEvent} />
          </div>
        </DispatchMotionCell>
      </CardBody>
    </Card>
  );
}
