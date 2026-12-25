'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { Event, Layer } from '@/app/types';
import { NavbarSlotPortal } from '@/components/layout/navbarshared';
import { TextAction } from '@/components/settings/blocks';
import { AlertTriangle, Check, SignalBars, SignalOff } from '@/components/ui/icons';
import DropPanel from '@/components/ui/overlay/DropPanel';
import { useLockPaused } from '@/hooks/useLockPaused';
import { useOfflineMaps, type OfflineMaps } from '@/hooks/useOfflineMaps';
import { storageState, type AppCopy, type StorageState } from '@/lib/offline/appCopy';
import { boardStatus, formatBytes, percent, storageLow, type StatusTone } from '@/lib/offline/boardStatus';
import { EVENT_SIZE_LARGE, EVENT_SIZE_LIMIT, type EventSize } from '@/lib/eventSize';
import { describeChange } from '@/lib/offline/describeChange';
import type { DispatchOutboxItem, RefusedChange } from '@/lib/offline/dispatchOutbox';

const count = (n: number) => `${n} change${n === 1 ? '' : 's'}`;
const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });

const COUNT: Record<StatusTone, string> = {
  ok: 'bg-status-card-green text-status-on-green',
  busy: 'bg-status-card-blue text-status-on-blue',
  warn: 'bg-status-card-yellow text-status-on-yellow',
  bad: 'bg-status-card-red text-status-on-red',
};
const SIGN: Record<StatusTone, string> = { ok: 'text-status-green', busy: 'text-status-blue', warn: 'text-status-orange', bad: 'text-status-red' };
const TEXT: Record<StatusTone, string> = { ok: 'text-surface-light', busy: 'text-surface-light', warn: 'text-status-orange', bad: 'text-status-red' };
const EASE = { duration: 0.22, ease: 'easeOut' } as const;

export interface BoardStatusProps {
  event?: Event;
  connected: boolean;
  /** When the connection was lost. */
  since: number | null;
  waiting: DispatchOutboxItem[];
  refused: RefusedChange[];
  /** Changes this browser couldn't store: closing the tab loses them. */
  unsafe: number;
  /** The session ran out: nothing goes until someone signs in again. */
  signIn: boolean;
  appCopy: AppCopy;
  layers: Layer[];
  /** Whether the venue's map images are kept on this computer; null when it has none. */
  imagesSaved: boolean | null;
  /** When this event was last saved on this computer. */
  savedAt: number | null;
  /** The board is showing the saved copy: the server hasn't answered since it opened. */
  fromCopy: boolean;
  /** Full screen hides the navbar: the status then shows in a corner, and only when something is wrong. */
  fullScreen: boolean;
  /** How full the event is; null for those it isn't shown to (only admins see it). */
  size: EventSize | null;
  onRetry: (change: RefusedChange) => void;
  onDiscard: (id: string) => void;
}

/**
 * The board's connection, unsent changes and saved copy (src/lib/offline), as a small status in the navbar that
 * opens into the details. A change of state also slides a short notice up from the bottom; it takes no clicks and
 * leaves by itself.
 */
export default function BoardStatus(props: BoardStatusProps) {
  const { event, connected, waiting, refused, unsafe, signIn, appCopy, fullScreen, layers, size } = props;
  const maps = useOfflineMaps(layers, event?.venue?.name ?? '');
  const [open, setOpen] = useState(false);
  const [storage, setStorage] = useState<StorageState | null>(null);
  // Chrome, Edge and Safari answer by themselves, without asking anyone, and often say no: then the row says what helps.
  const [protectRefused, setProtectRefused] = useState(false);
  const protect = async () => {
    const granted = await navigator.storage.persist().catch(() => false);
    setProtectRefused(!granted);
    setStorage(await storageState());
  };
  const status = boardStatus({ connected, waiting: waiting.length, refused: refused.length, unsafe, signIn, storageLow: storageLow(storage), eventShare: size?.share, saveMaps: !!event?.venue?.offlineMaps && maps.status === 'unsaved' });

  useEffect(() => {
    const read = () => void storageState().then(setStorage);
    read();
    const id = setInterval(read, 60_000);
    return () => clearInterval(id);
  }, [open, appCopy]);

  // With a saved copy the page opens again and still has them; without one, or unstored, closing it matters.
  const warnOnClose = unsafe > 0 || (waiting.length > 0 && appCopy !== 'saved');
  useEffect(() => {
    if (!warnOnClose) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [warnOnClose]);

  // Bars while connected, crossed out without a connection, a triangle when changes are in trouble: the shape says it too, not only the colour.
  const Sign = status.tone === 'bad' ? AlertTriangle : connected ? SignalBars : SignalOff;
  const chip = (
    <button
      type="button"
      onClick={() => setOpen(true)}
      aria-label={`Status: ${status.label}`}
      title={status.hint}
      data-testid="board-status"
      data-tone={status.tone}
      className={`order-first inline-flex h-8 items-center gap-2 pl-2 pr-3.5 text-sm font-medium hover:text-surface ${TEXT[status.tone]}`}
    >
      <Sign className={`size-4 shrink-0 ${SIGN[status.tone]}`} aria-hidden />
      <span className="relative whitespace-nowrap">
        {status.word}
        {!!status.count && (
          <span className={`absolute -top-2 left-full -ml-1 inline-flex h-3.5 min-w-3.5 items-center justify-center px-0.5 font-mono text-[10px] font-bold leading-none tabular-nums ${COUNT[status.tone]}`} data-testid="board-status-count">
            {status.count > 99 ? '99+' : status.count}
          </span>
        )}
      </span>
    </button>
  );

  return (
    <>
      {!fullScreen ? (
        <NavbarSlotPortal>{chip}</NavbarSlotPortal>
      ) : (
        status.tone !== 'ok' && <div className="fixed bottom-2 left-2 z-[390] border border-surface-liner bg-surface-deep">{chip}</div>
      )}
      <StatusNotice {...props} />
      <DropPanel isOpen={open} onClose={() => setOpen(false)} title={`Status: ${status.label}`} width="lg" testId="board-status-panel" bodyClassName="!pt-1.5">
        <StatusDetails {...props} maps={maps} storage={storage} protectRefused={protectRefused} onProtect={() => void protect()} />
      </DropPanel>
    </>
  );
}

interface Notice {
  key: number;
  text: string;
  bad: boolean;
}

/** One short line when something changes. */
function StatusNotice({ connected, waiting, refused, unsafe, fromCopy, savedAt }: BoardStatusProps) {
  const lockPaused = useLockPaused();
  const [notice, setNotice] = useState<Notice | null>(null);
  const before = useRef({ connected: true, refused: refused.length, unsafe: 0, fromCopy: false });

  useEffect(() => {
    const was = before.current;
    before.current = { connected, refused: refused.length, unsafe, fromCopy };
    const say = (text: string, bad = false) => setNotice({ key: Date.now(), text, bad });
    if (unsafe > was.unsafe) say("This browser's storage is full or blocked. Unsent changes will be lost if you close this tab.", true);
    else if (refused.length > was.refused) say(`${count(refused.length - was.refused)} couldn't be saved. See Status at the top.`, true);
    else if (fromCopy && !was.fromCopy && savedAt) say(`No connection. Working from the copy saved at ${clock(savedAt)}.`);
    else if (!connected && was.connected) say(`No connection. Keep working: changes are sent when it's back.${lockPaused ? " This screen won't lock meanwhile." : ''}`);
    else if (connected && !was.connected) say(waiting.length ? `Back online. Sending ${count(waiting.length)}.` : 'Back online.');
  }, [connected, refused.length, unsafe, fromCopy, savedAt, waiting.length, lockPaused]);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), notice.bad ? 10_000 : 4500);
    return () => clearTimeout(id);
  }, [notice]);

  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-3 z-[390] flex justify-center px-4">
      <AnimatePresence mode="wait">
        {notice && (
          <motion.p
            key={notice.key}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={EASE}
            data-testid="board-status-notice"
            className={`max-w-lg border bg-surface-deep/95 px-3 py-1.5 text-center text-sm shadow-lg ${notice.bad ? 'border-status-red text-surface-light' : 'border-surface-liner text-surface-light/90'}`}
          >
            {notice.text}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

/** The website's page on keeping an event safe on the dispatch computer. */
const PROTECT_HELP = 'https://www.crowdcad.org/docs/protecting-events#storage-protection';

function StatusDetails({
  event, connected, since, waiting, refused, unsafe, signIn, appCopy, savedAt, imagesSaved, fromCopy, maps, storage, protectRefused, onProtect, onRetry, onDiscard, size,
}: BoardStatusProps & { maps: OfflineMaps; storage: StorageState | null; protectRefused: boolean; onProtect: () => void }) {
  const lockPaused = useLockPaused();
  return (
    <>
      <div className="text-sm empty:hidden">
        {!connected && <p className="text-surface-faint">No connection{since ? ` since ${clock(since)}` : ''}. Keep working. Changes are kept on this computer and sent when it&apos;s back.</p>}
        {fromCopy && savedAt && <p className="text-status-orange">Showing the copy saved at {clock(savedAt)}. Other dispatchers&apos; changes since then aren&apos;t here yet.</p>}
        {lockPaused && <p className="text-status-orange" data-testid="idle-lock-waiting">This screen won&apos;t lock by itself until the connection is back. Don&apos;t leave it unattended.</p>}
        {signIn && waiting.length > 0 && <p className="text-status-orange">Sign in again to send your changes.</p>}
        {unsafe > 0 && <p className="text-status-red">Storage is full or blocked. {count(unsafe)} will be lost if you close this tab.</p>}
      </div>

      {refused.length > 0 && (
        <section aria-labelledby="outbox-refused">
          <h3 id="outbox-refused" className="text-sm font-semibold text-status-red">Not saved</h3>
          <p className="text-sm text-surface-faint">These aren&apos;t on the board. Try again, or enter them by hand and discard them here.</p>
          <ul>
            {refused.map((c) => (
              <RefusedRow key={c.id} change={c} event={event} onRetry={onRetry} onDiscard={onDiscard} />
            ))}
          </ul>
        </section>
      )}
      {waiting.length > 0 && (
        <section aria-labelledby="outbox-waiting">
          <h3 id="outbox-waiting" className="text-sm font-semibold">Waiting to send</h3>
          <ul>
            {waiting.map((c) => (
              <li key={c.id} className="border-b border-surface-liner/60 py-2 text-sm last:border-0">
                <ChangeText change={c} event={event} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {size && (
        <section aria-labelledby="event-size">
          <h3 id="event-size" className="text-sm font-semibold">Event size</h3>
          <ul className="text-sm" data-testid="event-size">
            <ReadyRow ok={size.share < EVENT_SIZE_LARGE} action={<ShareBar share={size.share} low={size.share >= EVENT_SIZE_LARGE} testId="event-size-bar" />}>
              About {percent(size.share)} full: {formatBytes(size.bytes)} of {formatBytes(EVENT_SIZE_LIMIT)}
              {size.share >= EVENT_SIZE_LARGE && '. When it is full, no more can be saved. Start another event for new calls before then'}
            </ReadyRow>
          </ul>
        </section>
      )}

      <section aria-labelledby="offline-ready">
        <h3 id="offline-ready" className="text-sm font-semibold">Ready for no connection</h3>
        <ul className="text-sm">
          <ReadyRow ok={appCopy === 'saved'}>
            {appCopy === 'saved'
              ? 'This board opens and reloads offline'
              : appCopy === 'saving'
                ? 'Saving the app…'
                : appCopy === 'unsupported'
                  ? 'This address can’t reload offline. Keep the tab open'
                  : 'The app isn’t saved yet. Keep the tab open'}
          </ReadyRow>
          <ReadyRow ok={!!savedAt}>{savedAt ? `Event saved on this computer at ${clock(savedAt)}` : 'Event not saved on this computer'}</ReadyRow>
          {imagesSaved !== null && <ReadyRow ok={imagesSaved}>{imagesSaved ? 'Venue map images saved' : 'Venue map images need the internet'}</ReadyRow>}
          {maps.status !== 'none' && maps.status !== 'loading' && (
            <ReadyRow ok={maps.status === 'saved'} action={maps.status === 'unsaved' && connected && <TextAction onClick={maps.save}>Save</TextAction>}>
              {maps.status === 'saved'
                ? `Street maps saved ${new Date(maps.area!.savedAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}`
                : maps.status === 'saving'
                  ? `Saving street maps${maps.progress?.total ? `, ${maps.progress.done} of ${maps.progress.total}` : ''}`
                  : maps.error
                    ? `Street maps not saved. ${maps.error}`
                    : 'Street maps need the internet until you save them'}
            </ReadyRow>
          )}
          {storage && (
            <ReadyRow ok={!storageLow(storage)} action={<ShareBar share={storage.quotaBytes > 0 ? storage.usedBytes / storage.quotaBytes : 0} low={storageLow(storage)} testId="storage-bar" />}>
              Storage: {formatBytes(storage.usedBytes)} used of {formatBytes(storage.quotaBytes)}
            </ReadyRow>
          )}
          {storage && (
            <ReadyRow ok={storage.persisted} action={!storage.persisted && <TextAction onClick={onProtect}>{protectRefused ? 'Try again' : 'Protect'}</TextAction>}>
              {storage.persisted
                ? 'Protected from browser cleanup'
                : protectRefused
                  ? <>Not protected by this browser yet. <a href={PROTECT_HELP} target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2">Details</a></>
                  : 'The browser may clear this if the disk fills up'}
            </ReadyRow>
          )}
        </ul>
      </section>
    </>
  );
}

/** How much of an allowance is used; the row's text says it in numbers. */
function ShareBar({ share: used, low, testId }: { share: number; low: boolean; testId: string }) {
  const share = Math.min(1, used);
  return (
    <span className="h-1.5 w-24 shrink-0 bg-surface-liner" aria-hidden data-testid={testId}>
      <span className={`block h-full min-w-0.5 ${low ? 'bg-status-card-yellow' : 'bg-accent'}`} style={{ width: `${share * 100}%` }} />
    </span>
  );
}

function ReadyRow({ ok, action, children }: { ok: boolean; action?: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-center gap-2 py-1">
      {ok ? <Check className="h-4 w-4 shrink-0 text-status-green" aria-label="Ready" /> : <AlertTriangle className="h-4 w-4 shrink-0 text-status-orange" aria-label="Not ready" />}
      <span className="min-w-0 flex-1">{children}</span>
      {action}
    </li>
  );
}
function ChangeText({ change, event }: { change: DispatchOutboxItem; event?: Event }) {
  return (
    <div className="flex gap-3">
      <span className="shrink-0 tabular-nums text-surface-faint">{clock(change.createdAt)}</span>
      <div className="min-w-0 break-words">
        {describeChange(change.ops, event).map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    </div>
  );
}

function RefusedRow({ change, event, onRetry, onDiscard }: { change: RefusedChange; event?: Event; onRetry: BoardStatusProps['onRetry']; onDiscard: BoardStatusProps['onDiscard'] }) {
  const [sure, setSure] = useState(false);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${clock(change.createdAt)} ${describeChange(change.ops, event).join('\n')}`);
      setCopied(true);
    } catch {
      // No clipboard on a plain-HTTP address: the text can still be selected.
    }
  };
  return (
    <li className="border-b border-surface-liner/60 py-2 text-sm last:border-0" data-testid="refused-change">
      <ChangeText change={change} event={event} />
      <p className="mt-1 text-status-red">{change.reason}</p>
      <div className="mt-1 flex flex-wrap gap-4">
        <TextAction onClick={() => onRetry(change)}>Try again</TextAction>
        <TextAction onClick={() => void copy()}>{copied ? 'Copied' : 'Copy'}</TextAction>
        <TextAction danger onClick={() => (sure ? onDiscard(change.id) : setSure(true))}>{sure ? 'Discard for good' : 'Discard'}</TextAction>
      </div>
    </li>
  );
}
