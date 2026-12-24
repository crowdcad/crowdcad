'use client';
/**
 * A short form in a drop panel (a transport unit, a clinic walk-up, a calendar entry): the title, the fields, and
 * Cancel / Submit. Submit is disabled while `onSubmit` runs, so a double press saves once.
 */
import React from 'react';
import { Button } from '@heroui/react';
import { useDispatchTerms } from '@/lib/dispatchVocabulary/context';
import DropPanel, { type PanelWidth } from './DropPanel';
import type { Anchor } from './anchor';

export function usePanelSubmit(onSubmit: () => void | Promise<void>) {
  const [submitting, setSubmitting] = React.useState(false);
  const handleSubmit = async (e?: React.FormEvent<HTMLFormElement>) => {
    e?.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      await onSubmit();
    } finally {
      setSubmitting(false);
    }
  };
  return { submitting, handleSubmit };
}

/** Cancel (red outline) and Submit (accent), the pair every form panel and sheet ends with. */
export function FormButtons({ onCancel, submitting, submitLabel, cancelLabel, submitTestId }: { onCancel: () => void; submitting?: boolean; submitLabel?: React.ReactNode; cancelLabel?: React.ReactNode; submitTestId?: string }) {
  const { t } = useDispatchTerms();
  return (
    <>
      <Button size="sm" onPress={onCancel} className="border border-status-red px-4 text-status-red hover:bg-status-red/10" variant="bordered">
        {cancelLabel ?? t('Cancel')}
      </Button>
      <Button size="sm" type="submit" className="bg-accent px-4 text-accent-foreground hover:bg-accent/90" isDisabled={submitting} data-testid={submitTestId}>
        {submitLabel ?? t('Submit')}
      </Button>
    </>
  );
}

export default function FormPanel({
  isOpen,
  onClose,
  title,
  onSubmit,
  formTestId,
  bodyTestId,
  anchor,
  width = 'md',
  submitLabel,
  children,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: React.ReactNode;
  onSubmit: () => void | Promise<void>;
  formTestId?: string;
  bodyTestId?: string;
  anchor?: Anchor;
  width?: PanelWidth;
  submitLabel?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { submitting, handleSubmit } = usePanelSubmit(onSubmit);
  return (
    <DropPanel isOpen={isOpen} onClose={onClose} title={title} anchor={anchor} width={width} isDismissable={!submitting} bodyClassName="p-0">
      <form onSubmit={handleSubmit} data-testid={formTestId} className="flex flex-col">
        <div className="flex flex-col gap-3 px-3 py-3" data-testid={bodyTestId}>
          {children}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-surface-liner px-3 py-2">
          <FormButtons onCancel={onClose} submitting={submitting} submitLabel={submitLabel} />
        </div>
      </form>
    </DropPanel>
  );
}
