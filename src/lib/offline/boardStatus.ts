import { EVENT_SIZE_ALMOST_FULL, EVENT_SIZE_LARGE } from '@/lib/eventSize';
import type { StorageState } from './appCopy';

export type StatusTone = 'ok' | 'busy' | 'warn' | 'bad';

const LOW_SHARE = 0.9;

export const storageLow = (s: StorageState | null): boolean => !!s && s.quotaBytes > 0 && s.usedBytes / s.quotaBytes >= LOW_SHARE;

export function formatBytes(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)} GB`;
  if (n >= 1e6) return `${Math.round(n / 1e6)} MB`;
  return `${Math.round(n / 1000)} KB`;
}

export interface BoardStatusInfo {
  tone: StatusTone;
  /** Everything in one phrase: the panel's title and what screen readers hear. */
  label: string;
  /** The word in the navbar. It keeps its width while the number beside it changes. */
  word: string;
  /** How many changes it is about, shown small above the word. */
  count?: number;
  /** What the word and the number mean, on hover. */
  hint: string;
}

export const percent = (share: number): string => `${Math.floor(share * 100)}%`;

const changes = (n: number) => `${n} change${n === 1 ? '' : 's'}`;

/** The navbar's one status, worst first. */
export function boardStatus(s: { connected: boolean; waiting: number; refused: number; unsafe: number; signIn: boolean; storageLow: boolean; saveMaps?: boolean; eventShare?: number }): BoardStatusInfo {
  if (s.unsafe) return { tone: 'bad', label: `${s.unsafe} at risk`, word: 'At risk', count: s.unsafe, hint: `${changes(s.unsafe)} couldn't be stored on this computer. Keep this tab open.` };
  if (s.refused) return { tone: 'bad', label: `${s.refused} not saved`, word: 'Not saved', count: s.refused, hint: `${changes(s.refused)} couldn't be saved. Click to see them.` };
  if (!s.connected) {
    return s.waiting
      ? { tone: 'warn', label: `Offline, ${s.waiting} waiting`, word: 'Offline', count: s.waiting, hint: `No connection. ${changes(s.waiting)} kept on this computer, sent when it's back.` }
      : { tone: 'warn', label: 'Offline', word: 'Offline', hint: "No connection. Keep working: changes are sent when it's back." };
  }
  if (s.signIn && s.waiting) return { tone: 'warn', label: `Sign in to send ${s.waiting}`, word: 'Sign in', count: s.waiting, hint: `Sign in again to send ${changes(s.waiting)}.` };
  const full = s.eventShare ?? 0;
  const eventUsed = `Storage ${percent(full)} Full`;
  if (full >= EVENT_SIZE_ALMOST_FULL) return { tone: 'bad', label: eventUsed, word: eventUsed, hint: `This event is at ${percent(full)} of the most it can hold. Start another event for new calls before it fills up.` };
  if (s.waiting) return { tone: 'busy', label: `Sending ${s.waiting}`, word: 'Sending', count: s.waiting, hint: `Sending ${changes(s.waiting)}.` };
  if (s.storageLow) return { tone: 'warn', label: 'Storage almost full', word: 'Storage almost full', hint: 'This browser is running out of room for offline changes.' };
  if (full >= EVENT_SIZE_LARGE) return { tone: 'warn', label: eventUsed, word: eventUsed, hint: `This event is at ${percent(full)} of the most it can hold.` };
  if (s.saveMaps) return { tone: 'busy', label: 'Save offline maps', word: 'Save offline maps', hint: "This venue's street maps aren't saved on this computer yet." };
  return { tone: 'ok', label: 'Connected', word: 'Connected', hint: 'Connected. Changes are saved as you make them.' };
}
