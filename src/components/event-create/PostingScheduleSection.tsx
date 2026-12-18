import React from 'react';
import { Input } from '@heroui/react';
import { X } from '@/components/ui/icons';
import { randomId } from '@/lib/utils';
import { SettingRow, TextAction } from '@/components/settings/blocks';

type ScheduleChip = { id: string; time: string; editable: boolean };

type Props = {
  postsEnabled: boolean;
  scheduleBy: string;
  setScheduleBy: (value: string) => void;
  scheduleChips: ScheduleChip[];
  setScheduleChips: React.Dispatch<React.SetStateAction<ScheduleChip[]>>;
  editingChipId: string | null;
  setEditingChipId: React.Dispatch<React.SetStateAction<string | null>>;
  editingChipValue: string;
  setEditingChipValue: React.Dispatch<React.SetStateAction<string>>;
  setPostingTimes: (updater: (prev: string[]) => string[]) => void;
  inputClassNames: {
    label: string;
    inputWrapper: string;
    input: string;
  };
};

const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const pad = (t: string) => t.replace(/^(\d):/, '0$1:');
const byTime = (a: string, b: string) => a.localeCompare(b);

/**
 * When teams move: every N minutes between the event's start and end, made into a list of change times that
 * wraps onto as many lines as it needs. Click a time to change it, × to drop it, Add time for an extra one.
 */
export default function PostingScheduleSection({
  postsEnabled,
  scheduleBy,
  setScheduleBy,
  scheduleChips,
  setScheduleChips,
  editingChipId,
  setEditingChipId,
  editingChipValue,
  setEditingChipValue,
  setPostingTimes,
  inputClassNames,
}: Props) {
  const remove = (chip: ScheduleChip) => {
    setScheduleChips((prev) => prev.filter((c) => c.id !== chip.id));
    if (chip.time) setPostingTimes((prev) => prev.filter((t) => t !== chip.time));
  };

  // Save an edited (or new) time: a bad or empty value puts the old one back (or drops a new, empty one).
  const commit = (chip: ScheduleChip, value = editingChipValue.trim()) => {
    setEditingChipId(null);
    if (!TIME.test(value)) {
      if (!chip.time) setScheduleChips((prev) => prev.filter((c) => c.id !== chip.id));
      return;
    }
    const time = pad(value);
    setScheduleChips((prev) =>
      prev
        .filter((c) => c.id === chip.id || c.time !== time)
        .map((c) => (c.id === chip.id ? { ...c, time } : c))
        .sort((a, b) => byTime(a.time, b.time))
    );
    setPostingTimes((prev) => [...new Set([...prev.filter((t) => t !== chip.time), time])].sort(byTime));
  };

  const addTime = () => {
    const id = randomId();
    setScheduleChips((prev) => [...prev, { id, time: '', editable: true }]);
    setEditingChipId(id);
    setEditingChipValue('');
  };

  return (
    <div className={`mt-6 ${!postsEnabled ? 'pointer-events-none opacity-40' : ''}`} aria-disabled={!postsEnabled}>
      <div className="text-xs font-semibold uppercase tracking-wider text-surface-faint">Rotation</div>
      <SettingRow label="Teams move every" hint="Made from the event's start and end. Change any time below.">
        <div className="w-28">
          <Input
            aria-label="Move every (minutes)"
            variant="flat"
            placeholder="75"
            value={scheduleBy}
            onValueChange={setScheduleBy}
            type="number"
            min="1"
            endContent={<span className="text-sm text-surface-faint">min</span>}
            isDisabled={!postsEnabled}
            classNames={inputClassNames}
            size="sm"
          />
        </div>
      </SettingRow>

      <div className="mt-4 flex items-baseline justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-surface-faint">
          Change times{scheduleChips.length ? ` · ${scheduleChips.length}` : ''}
        </span>
        <TextAction onClick={addTime} disabled={!postsEnabled} data-testid="posting-add-time">
          Add time
        </TextAction>
      </div>
      {scheduleChips.length === 0 ? (
        <p className="mt-2 text-sm text-surface-faint">No change times. Teams stay at their first post.</p>
      ) : (
        <ul className="mt-2 flex flex-wrap gap-2" aria-label="Change times">
          {scheduleChips.map((chip) => (
            <li key={chip.id} className="inline-flex h-9 items-center border border-surface-liner font-mono text-sm">
              {editingChipId === chip.id ? (
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label="Change time (HH:MM)"
                  placeholder="HH:MM"
                  value={editingChipValue}
                  onChange={(e) => setEditingChipValue(e.target.value)}
                  onBlur={() => commit(chip)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commit(chip);
                    if (e.key === 'Escape') commit(chip, chip.time);
                  }}
                  autoFocus
                  className="h-full w-[4.5rem] bg-transparent px-2.5 text-surface-light outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setEditingChipId(chip.id);
                    setEditingChipValue(chip.time);
                  }}
                  className="h-full px-2.5 text-surface-light hover:text-accent"
                  aria-label={`Change ${chip.time}`}
                >
                  {chip.time}
                </button>
              )}
              <button
                type="button"
                onClick={() => remove(chip)}
                className="h-full border-l border-surface-liner px-2 text-surface-faint hover:text-status-red"
                aria-label={`Remove ${chip.time || 'time'}`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
