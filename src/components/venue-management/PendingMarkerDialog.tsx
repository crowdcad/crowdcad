import React from 'react';
import { Button, Checkbox, Input } from '@heroui/react';

interface PendingMarkerDialogProps {
  markerNameInput: string;
  markerInputRef: React.RefObject<HTMLInputElement | null>;
  setMarkerNameInput: (value: string) => void;
  markerIsClinicInput: boolean;
  setMarkerIsClinicInput: (value: boolean) => void;
  onConfirm: () => void;
  onCancel: () => void;
  /** Why the name can't be used (another location has it). */
  error?: string | null;
}

export default function PendingMarkerDialog({
  markerNameInput,
  markerInputRef,
  setMarkerNameInput,
  markerIsClinicInput,
  setMarkerIsClinicInput,
  onConfirm,
  onCancel,
  error,
}: PendingMarkerDialogProps) {
  return (
    <div
      className="fixed z-30 w-52 rounded-lg border border-status-blue bg-surface-deepest p-3 shadow-xl"
      style={{
        left: '50%',
        top: '50%',
        transform: 'translate(-50%, -50%)',
      }}
    >
      <p className="mb-2 text-xs font-medium text-surface-light">Name this location:</p>
      <Input aria-label="Location name"
        ref={markerInputRef}
        value={markerNameInput}
        onValueChange={setMarkerNameInput}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onConfirm();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onCancel();
          }
        }}
        placeholder="Location name"
        isInvalid={!!error}
        errorMessage={error ?? undefined}
        size="sm"
        variant="flat"
        color="default"
        classNames={{
          input: 'text-surface-light text-sm outline-none focus:outline-none data-[focus=true]:outline-none',
          inputWrapper: 'px-4 hover:bg-surface-deep mb-2',
        }}
      />
      <Checkbox
        isSelected={markerIsClinicInput}
        onValueChange={setMarkerIsClinicInput}
        size="sm"
        classNames={{ label: 'text-surface-light text-xs' }}
      >
        Mark as Clinic
      </Checkbox>
      <div className="flex gap-2 mt-2">
        <Button size="sm" radius="full" variant="flat" onPress={onCancel} className="flex-1">
          Cancel
        </Button>
        <Button
          size="sm"
          radius="full"
          onPress={onConfirm}
          className="flex-1 bg-accent hover:bg-accent/90 text-accent-foreground"
        >
          Confirm
        </Button>
      </div>
    </div>
  );
}
