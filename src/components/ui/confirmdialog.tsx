'use client';
/**
 * An in-app "Are you sure?" for destructive actions, in place of window.confirm: the confirm button shows a
 * spinner while the action runs, and a failure shows in it instead of an alert. It drops from the button that
 * asked (a drop panel); `blocking` makes it a centred dialog instead, for event-wide actions.
 *
 *   const { confirm, dialog } = useConfirmDialog();
 *   confirm({ title: 'Delete event?', message: '…', confirmLabel: 'Delete', onConfirm: () => deleteIt() });
 *   return <>{…}{dialog}</>;
 */
import { useState, type ReactNode } from 'react';
import { Button, ModalBody, ModalFooter, ModalHeader } from '@heroui/react';
import AppDialog from '@/components/ui/overlay/AppDialog';
import DropPanel from '@/components/ui/overlay/DropPanel';

export interface ConfirmRequest {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  /** Runs when confirmed; the dialog closes once it resolves, and shows the error if it throws. */
  onConfirm: () => Promise<void>;
  /** A centred dialog that stops the page, for event-wide actions; otherwise it drops from the button. */
  blocking?: boolean;
}

export function useConfirmDialog(): { confirm: (request: ConfirmRequest) => void; dialog: ReactNode } {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    if (busy) return;
    setRequest(null);
    setError(null);
  };

  const run = async () => {
    if (!request) return;
    setBusy(true);
    setError(null);
    try {
      await request.onConfirm();
      setRequest(null);
    } catch (err) {
      console.error(`${request.title} failed:`, err);
      setError('That did not work. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const message = (
    <>
      <div className="text-sm text-surface-light">{request?.message}</div>
      {error && (
        <p className="text-sm text-status-red" role="alert">
          {error}
        </p>
      )}
    </>
  );
  const buttons = (
    <>
      <Button size="sm" variant="flat" onPress={close} isDisabled={busy} data-testid="confirm-dialog-cancel">
        Cancel
      </Button>
      <Button size="sm" className="bg-status-card-red text-status-on-red" onPress={run} isLoading={busy} data-testid="confirm-dialog-confirm">
        {request?.confirmLabel}
      </Button>
    </>
  );

  const dialog = request?.blocking ? (
    <AppDialog isOpen={!!request} onClose={close} isDismissable={!busy} size="sm" testId="confirm-dialog">
      <ModalHeader>{request?.title}</ModalHeader>
      <ModalBody>{message}</ModalBody>
      <ModalFooter>{buttons}</ModalFooter>
    </AppDialog>
  ) : (
    <DropPanel isOpen={!!request} onClose={close} isDismissable={!busy} title={request?.title} width="sm" footer={buttons} testId="confirm-dialog">
      {message}
    </DropPanel>
  );

  return { confirm: setRequest, dialog };
}
