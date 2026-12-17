'use client';
/**
 * Lite mode's storage notice and the events kept in this browser.
 *
 * Lite events live only in this browser's IndexedDB (localStorage as a
 * fallback, src/lib/liteEventStore.ts) and are never sent anywhere, so the
 * person using Lite holds them. This makes that plain and lets them reopen or
 * delete every event stored here, including ones from earlier visits that
 * nothing else lists. The list has its own scrolling box on the start page, so
 * the page doesn't move as it fills in.
 */
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger } from '@heroui/react';
import { MoreVertical } from '@/components/ui/icons';
import { deleteLiteEvent, listLiteEvents, type LiteEventDraft } from '@/lib/liteEventStore';
import { useConfirmDialog } from '@/components/ui/confirmdialog';

/** Shown wherever Lite takes data in. */
export function LiteStorageNotice({ className = '' }: { className?: string }) {
  return (
    <p className={`text-xs text-surface-faint ${className}`} data-testid="lite-storage-notice">
      Lite keeps everything in this browser on this device. It&apos;s never sent to CrowdCAD, and you&apos;re responsible
      for it: who uses this device, exporting it and deleting it. Clearing your browser data deletes it for good.
    </p>
  );
}

function openHref(event: LiteEventDraft): string {
  return event.status === 'active' ? `/lite/events/${event.id}/dispatch` : `/lite/create?eventId=${event.id}`;
}

function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
function summary(event: LiteEventDraft): string {
  const teams = new Set((event.staff ?? []).map((s) => s.team)).size;
  const calls = event.calls?.length ?? 0;
  if (event.status !== 'active') return teams ? `Setup: ${plural(teams, 'team')} so far` : 'Setup not finished';
  return `${plural(teams, 'team')}, ${plural(calls, 'call')}`;
}

export default function LiteStoredEvents({ className = '' }: { className?: string }) {
  const [events, setEvents] = useState<LiteEventDraft[] | null>(null);
  const { confirm, dialog } = useConfirmDialog();

  const reload = useCallback(async () => {
    try {
      setEvents(await listLiteEvents());
    } catch {
      setEvents([]);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const remove = (event: LiteEventDraft) =>
    confirm({
      title: 'Delete from this browser?',
      message: `“${event.name || 'Untitled event'}” and all its logs will be deleted from this browser. It can't be recovered.`,
      confirmLabel: 'Delete',
      blocking: true,
      onConfirm: async () => {
        await deleteLiteEvent(event.id);
        await reload();
      },
    });

  const removeAll = () =>
    confirm({
      title: 'Delete all Lite events?',
      message: `All ${events?.length ?? 0} events stored in this browser and their logs will be deleted. They can't be recovered.`,
      confirmLabel: 'Delete all',
      blocking: true,
      onConfirm: async () => {
        for (const e of events ?? []) await deleteLiteEvent(e.id);
        await reload();
      },
    });

  return (
    <section
      className={`flex min-h-0 flex-col border border-surface-liner bg-surface-deep ${className}`}
      aria-labelledby="lite-stored-heading"
      data-testid="lite-stored-events"
    >
      <div className="flex h-12 flex-none items-center justify-between gap-2 border-b border-surface-liner px-4">
        <h2 id="lite-stored-heading" className="text-lg font-bold text-surface-light">
          Events in this browser
        </h2>
        {events && events.length > 1 && (
          <Button size="sm" variant="light" className="text-status-red" onPress={removeAll} data-testid="lite-delete-all">
            Delete all
          </Button>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {events && events.length > 0 ? (
          <ul className="flex flex-col divide-y divide-surface-liner">
            {events.map((event) => {
              const running = event.status === 'active';
              const name = event.name || 'Untitled event';
              return (
                <li key={event.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_7rem_11rem_auto]">
                  <div className="min-w-0">
                    <span className="block truncate font-semibold text-surface-light">{name}</span>
                    <span className="block truncate text-sm text-surface-faint">{summary(event)}</span>
                  </div>
                  <span
                    className={`hidden justify-self-start px-2 py-0.5 text-xs font-bold uppercase tracking-wider sm:block ${
                      running ? 'bg-status-green text-white' : 'border border-status-orange text-status-orange'
                    }`}
                  >
                    {running ? 'Running' : 'In setup'}
                  </span>
                  <span className="hidden font-mono text-xs text-surface-faint sm:block">{when(event.updatedAt)}</span>
                  <div className="flex items-center justify-end gap-1">
                    <Link
                      href={openHref(event)}
                      className={`flex h-10 items-center px-4 text-sm font-bold uppercase tracking-wider ${
                        running ? 'bg-surface-light text-surface-deepest hover:bg-surface-light/85' : 'border border-surface-light/40 text-surface-light hover:bg-surface-light/10'
                      }`}
                    >
                      {running ? 'Resume' : 'Finish setup'}
                    </Link>
                    <Dropdown placement="bottom-end">
                      <DropdownTrigger>
                        <Button isIconOnly size="sm" variant="light" aria-label={`More for ${name}`} className="h-10 w-8 min-w-8">
                          <MoreVertical className="h-5 w-5 text-surface-light" aria-hidden="true" />
                        </Button>
                      </DropdownTrigger>
                      <DropdownMenu aria-label={`${name} actions`}>
                        <DropdownItem key="open" href={openHref(event)}>
                          {running ? 'Resume' : 'Finish setup'}
                        </DropdownItem>
                        <DropdownItem
                          key="delete"
                          className="text-status-red"
                          color="danger"
                          aria-label={`Delete ${name} from this browser`}
                          onPress={() => remove(event)}
                          data-testid="lite-delete-event"
                        >
                          Delete from this browser
                        </DropdownItem>
                      </DropdownMenu>
                    </Dropdown>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-4 py-4 text-sm text-surface-faint">
            {events ? 'Events you start show up here, so you can pick one back up after closing the tab.' : '\u00a0'}
          </p>
        )}
      </div>
      {dialog}
    </section>
  );
}
