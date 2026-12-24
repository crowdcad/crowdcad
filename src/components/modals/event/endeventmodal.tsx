"use client";
import { LABELED_FIELD_CLASSNAMES } from '@/components/ui/fieldClassNames';

import * as React from "react";
import {
  ModalHeader,
  ModalBody,
  ModalFooter,
  Button,
  Input,
} from '@heroui/react';
import AppDialog from '@/components/ui/overlay/AppDialog';

type Props = {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
};

const CONFIRM_PHRASE = "End Event";

export default function EndEventModal({ isOpen, onClose, onConfirm }: Props) {
  const [value, setValue] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (isOpen) setValue("");
  }, [isOpen]);

  // Any capitalization: case is hard to see in the condensed UI's font.
  const canSubmit = value.trim().toLowerCase() === CONFIRM_PHRASE.toLowerCase();

  const inputClassNames = LABELED_FIELD_CLASSNAMES;

  const handleConfirm = async () => {
    if (!canSubmit || submitting) return;
    try {
      setSubmitting(true);
      await Promise.resolve(onConfirm());
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppDialog isOpen={isOpen} onClose={onClose} testId="end-event-dialog">
        {(close) => (
          <>
            <ModalHeader className="text-2xl font-bold text-surface">
              End Event
            </ModalHeader>

            <ModalBody className="space-y-3">
              <p className="text-sm text-surface-light">
                Data collection and dispatch logs will stop immediately. No further calls, status changes,
                or activity can be logged after this, and it cannot be undone.
              </p>
              <Input
                autoFocus
                label={`Type "${CONFIRM_PHRASE}" to confirm`}
                labelPlacement="outside"
                variant="flat"
                size="lg"
                radius="lg"
                classNames={{ ...inputClassNames, base: "pt-2" }}
                value={value}
                onValueChange={setValue}
                onKeyDown={(e) => {
                  // The field keeps its keys to itself, so Escape has to close the dialog from here
                  if (e.key === "Escape") onClose();
                  if (e.key === "Enter" && canSubmit) {
                    e.preventDefault();
                    handleConfirm();
                  }
                }}
              />
            </ModalBody>

            <ModalFooter className="flex justify-end gap-2">
              <Button
                onPress={() => { close(); onClose(); }}
                className="px-4 py-2 hover:bg-surface-deep border border-surface-liner text-surface-light"
                variant="bordered"
                radius="lg"
              >
                Cancel
              </Button>
              <Button
                onPress={handleConfirm}
                isDisabled={!canSubmit || submitting}
                isLoading={submitting}
                radius="lg"
                className="px-4 py-2 bg-status-card-red text-status-on-red"
              >
                End Event
              </Button>
            </ModalFooter>
          </>
        )}
    </AppDialog>
  );
}
