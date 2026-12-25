'use client';
/**
 * Settings > Records: download everything the organization keeps as one file, or clear it (src/lib/records). Clearing
 * runs on the server, shows first how much would go, and asks for the admin's password (and code).
 */
import { useState } from 'react';
import { Button, ModalBody, ModalFooter, ModalHeader } from '@heroui/react';
import { SettingRow, SettingsBlock, TextAction } from '@/components/settings/blocks';
import AppDialog from '@/components/ui/overlay/AppDialog';
import { ConfirmIdentity } from '@/components/auth/secondfactor';
import { useAuth } from '@/hooks/useauth';
import { downloadTextFile } from '@/lib/downloadFile';
import { clearAllRecords, exportAllRecords, type ClearReport } from '@/lib/records/client';

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

const contents = (r: ClearReport) =>
  [count(r.events, 'event'), count(r.venues, 'venue'), count(r.roster, 'person on the roster', 'people on the roster')].join(', ');

export default function AdminAllRecordsSection() {
  const { user } = useAuth();
  const [progress, setProgress] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** What clearing would delete: the dialog is open while this is set. */
  const [plan, setPlan] = useState<ClearReport | null>(null);
  const [checking, setChecking] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [done, setDone] = useState<ClearReport | null>(null);

  const download = async () => {
    setError(null);
    setMessage(null);
    setProgress('Preparing…');
    try {
      const { fileName, parts, events } = await exportAllRecords(user?.email ?? user?.uid ?? '', (n, total) => setProgress(`Event ${n + 1} of ${total}…`));
      downloadTextFile(fileName, parts, 'application/json;charset=utf-8');
      setMessage(`Downloaded ${count(events, 'event')} and everything else as ${fileName}.`);
    } catch (err) {
      console.error('Downloading all records failed:', err);
      setError("Couldn't download the records, so nothing was saved. Check your connection and try again.");
    } finally {
      setProgress(null);
    }
  };

  const open = async () => {
    setError(null);
    setMessage(null);
    setChecking(true);
    try {
      setPlan(await clearAllRecords(true));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't check what would be cleared.");
    } finally {
      setChecking(false);
    }
  };

  const clear = async () => {
    setClearing(true);
    try {
      setDone(await clearAllRecords(false));
    } finally {
      setClearing(false);
    }
  };

  const close = () => {
    if (clearing) return;
    // The rest of the page still lists what was just deleted.
    if (done) window.location.reload();
    else setPlan(null);
  };

  const nothing = !!plan && plan.events + plan.venues + plan.roster === 0;

  return (
    <SettingsBlock title="All records" testId="admin-all-records-section">
      <SettingRow label="Download all records" hint="Everything your organization keeps, as one JSON file. It holds patient details, so keep it somewhere safe.">
        <TextAction onClick={() => void download()} disabled={progress !== null} data-testid="records-download-all">
          {progress ?? 'Download'}
        </TextAction>
      </SettingRow>
      <SettingRow label="Clear all data" hint="Deletes every event, venue and roster entry. Accounts, settings, the audit log and events on legal hold stay.">
        <TextAction danger onClick={() => void open()} disabled={checking || progress !== null} data-testid="records-clear-all">
          {checking ? 'Checking…' : 'Clear'}
        </TextAction>
      </SettingRow>
      {message && (
        <p className="py-2 text-sm text-surface-faint" role="status">
          {message}
        </p>
      )}
      {error && (
        <p className="py-2 text-sm text-status-red" role="alert">
          {error}
        </p>
      )}

      <AppDialog isOpen={!!plan} onClose={close} isDismissable={!clearing && !done} size="md" testId="records-clear-dialog">
        <ModalHeader>{done ? 'Data cleared' : 'Clear all data?'}</ModalHeader>
        <ModalBody className="gap-3 pb-5 text-sm text-surface-light">
          {done ? (
            <>
              <p>Deleted {contents(done)}.</p>
              {done.held.length > 0 && <p>{count(done.held.length, 'event')} on legal hold stayed.</p>}
              {!done.maps && <p>Uploaded venue maps are still in Cloud Storage. Delete them there, in the venue_maps folder.</p>}
            </>
          ) : nothing ? (
            <p>There&apos;s nothing to clear.</p>
          ) : (
            plan && (
              <>
                <p>
                  This permanently deletes {contents(plan)}, and everything kept for them. It can&apos;t be undone, so download all records first if you might need them.
                </p>
                {plan.running > 0 && (
                  <p className="font-semibold text-status-red" role="alert">
                    {count(plan.running, 'event is', 'events are')} running now. Clearing deletes {plan.running === 1 ? 'it' : 'them'} from under the people working.
                  </p>
                )}
                {plan.held.length > 0 && (
                  <p>
                    {count(plan.held.length, 'event')} on legal hold will stay: {plan.held.map((e) => e.name || e.id).join(', ')}.
                  </p>
                )}
                <ConfirmIdentity onConfirmed={clear} submitLabel="Clear all data" danger onCancel={close} />
              </>
            )
          )}
        </ModalBody>
        {(done || nothing) && (
          <ModalFooter>
            <Button onPress={close} className="bg-accent text-accent-foreground">
              Close
            </Button>
          </ModalFooter>
        )}
      </AppDialog>
    </SettingsBlock>
  );
}
