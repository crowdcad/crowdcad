"use client";

import React, { useState } from 'react';
import { getLocalTimeZone, parseDate, Time, today, type CalendarDate } from '@internationalized/date';
import { DatePicker, Input, TimeInput } from '@heroui/react';
import { SettingRow, SettingsBlock, TextAction } from '@/components/settings/blocks';
import { Calendar } from '@/components/ui/icons';
import type { Event } from '@/app/types';
import SurgeCriteriaSection from './SurgeCriteriaSection';
import { EVENT_INPUT_CLASSNAMES } from './fieldClassNames';

/** The event's date for the date picker; today when unset or unreadable. */
function calendarDateOf(date: string | undefined): CalendarDate {
  try {
    if (date) return parseDate(date);
  } catch {
    // fall through
  }
  return today(getLocalTimeZone());
}

/** A stored "HH:MM" as a time input's value; null when unset. */
function timeOf(value: string | undefined): Time | null {
  const m = /^(\d{2}):(\d{2})$/.exec(value ?? '');
  return m ? new Time(Number(m[1]), Number(m[2])) : null;
}

const hhmm = (t: Time) => `${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}`;

type Props = {
  eventData: Partial<Event>;
  setEventData: React.Dispatch<React.SetStateAction<Partial<Event> & { eventEquipment: Event['eventEquipment'] }>>;
  scheduleFrom: Time;
  setScheduleFrom: (time: Time) => void;
  scheduleTo: Time;
  setScheduleTo: (time: Time) => void;
  inputClassNames?: {
    label: string;
    inputWrapper: string;
    input: string;
  };
};

export default function MetadataSection({
  eventData,
  setEventData,
  scheduleFrom,
  setScheduleFrom,
  scheduleTo,
  setScheduleTo,
  inputClassNames = EVENT_INPUT_CLASSNAMES,
}: Props) {
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const crossesMidnight =
    scheduleTo.hour * 60 + scheduleTo.minute <= scheduleFrom.hour * 60 + scheduleFrom.minute;

  const timeField = {
    variant: 'flat' as const,
    color: 'default' as const,
    hourCycle: 24 as const,
    classNames: inputClassNames,
    className: 'w-36',
  };

  // Rows like Settings': the name on top, then each time on its own row with what it means under its label.
  return (
    <div className="flex flex-col gap-6">
      <Input
        label="Event Name"
        labelPlacement="outside"
        variant="flat"
        color="default"
        placeholder="Enter event name"
        value={eventData.name || ''}
        onValueChange={(value) => setEventData((prev) => ({ ...prev, name: value }))}
        isRequired
        classNames={inputClassNames}
        size="lg"
      />

      <SettingsBlock title="When">
        <SettingRow label="Date">
          <DatePicker<CalendarDate>
            aria-label="Event Date"
            variant="flat"
            color="default"
            value={calendarDateOf(eventData.date)}
            onChange={(date) => {
              if (date) {
                setEventData((prev) => ({ ...prev, date: date.toString() }));
              }
            }}
            isRequired
            // Our calendar icon, so it follows the condensed look's sharp glyphs.
            selectorIcon={<Calendar className="h-4 w-4" />}
            classNames={inputClassNames}
            className="w-44"
          />
        </SettingRow>
        <SettingRow label="Call time" hint="When staff arrive. Optional; shows on the calendar and the venue's overview.">
          <TimeInput
            {...timeField}
            aria-label="Call Time"
            value={timeOf(eventData.callTime)}
            onChange={(value) => setEventData((prev) => ({ ...prev, callTime: value ? hhmm(value) : '' }))}
            data-testid="event-call-time"
          />
        </SettingRow>
        <SettingRow label="Start time" hint="When the event's window begins. The event goes active when you create it, not at this time.">
          <TimeInput {...timeField} aria-label="Start Time" value={scheduleFrom} onChange={(value) => value && setScheduleFrom(value)} isRequired />
        </SettingRow>
        <SettingRow
          label="End time"
          hint={
            crossesMidnight
              ? 'Ends the next day, past midnight. The event stays open until you finish it, or an hour after this with no activity.'
              : 'Doesn\'t end the event on its own: it stays open until you finish it, or an hour after this with no activity.'
          }
        >
          <TimeInput {...timeField} aria-label="End Time" value={scheduleTo} onChange={(value) => value && setScheduleTo(value)} isRequired />
        </SettingRow>
      </SettingsBlock>

      <SettingsBlock
        title="Advanced settings"
        action={
          <TextAction onClick={() => setAdvancedOpen((v) => !v)} aria-expanded={advancedOpen} aria-label="Advanced settings">
            {advancedOpen ? 'Hide' : 'Show'}
          </TextAction>
        }
      >
        {advancedOpen && (
          <div className="pt-3">
            <SurgeCriteriaSection eventData={eventData} setEventData={setEventData} inputClassNames={inputClassNames} />
          </div>
        )}
      </SettingsBlock>
    </div>
  );
}
