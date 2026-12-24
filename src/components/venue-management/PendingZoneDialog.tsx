import React, { useState } from 'react';
import { Button, Checkbox, Input } from '@heroui/react';
import { ZONE_COLOR_PALETTE } from '@/lib/zoneColors';
import DispatchZoneCheckbox from './DispatchZoneCheckbox';

interface PendingZoneDialogProps {
  zoneNameInput: string;
  zoneNameInputRef: React.RefObject<HTMLInputElement | null>;
  setZoneNameInput: (value: string) => void;
  zoneColorInput: string;
  setZoneColorInput: (value: string) => void;
  zoneIsDispatchZoneInput: boolean;
  setZoneIsDispatchZoneInput: (value: boolean) => void;
  onConfirm: () => void;
  onCancel: () => void;
  /** "Keep out of other zones": shown when the layer has other zones (src/lib/zoneClip.ts). */
  noOverlap?: { on: boolean; set: (on: boolean) => void };
  /** Why the last Confirm was refused (e.g. the shape lies inside other zones). */
  error?: string | null;
}

export default function PendingZoneDialog({
  zoneNameInput,
  zoneNameInputRef,
  setZoneNameInput,
  zoneColorInput,
  setZoneColorInput,
  zoneIsDispatchZoneInput,
  setZoneIsDispatchZoneInput,
  onConfirm,
  onCancel,
  noOverlap,
  error,
}: PendingZoneDialogProps) {
  // An area needs a name: Confirm without one flags the field instead of adding (or dropping) the area.
  const [nameMissing, setNameMissing] = useState(false);
  const confirm = () => {
    if (!zoneNameInput.trim()) {
      setNameMissing(true);
      zoneNameInputRef.current?.focus();
      return;
    }
    onConfirm();
  };

  return (
    <div
      className="fixed z-30 w-60 rounded-lg border border-status-blue bg-surface-deepest p-3 shadow-xl"
      style={{
        left: '50%',
        top: '50%',
        transform: 'translate(-50%, -50%)',
      }}
    >
      <Input
        ref={zoneNameInputRef}
        value={zoneNameInput}
        onValueChange={(value) => {
          setZoneNameInput(value);
          if (value.trim()) setNameMissing(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            confirm();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onCancel();
          }
        }}
        label="Area name"
        labelPlacement="outside"
        placeholder="Lower concourse"
        isRequired
        isInvalid={nameMissing}
        errorMessage="This field is required."
        size="sm"
        variant="flat"
        color="default"
        className="mb-2"
        classNames={{
          label: 'text-[11px] font-medium text-surface-light/70',
          input: 'text-surface-light text-sm outline-none focus:outline-none data-[focus=true]:outline-none',
          inputWrapper: 'px-4 hover:bg-surface-deep',
        }}
      />
      <p className="mb-1 text-[11px] font-medium text-surface-light/70">Color:</p>
      <div className="mb-2 flex flex-wrap gap-1.5">
        {ZONE_COLOR_PALETTE.map((color) => (
          <button
            key={color}
            type="button"
            aria-label={`Use color ${color}`}
            onClick={() => setZoneColorInput(color)}
            className={`h-5 w-5 rounded-full transition ${zoneColorInput === color ? 'ring-2 ring-offset-1 ring-offset-surface-deepest ring-surface-light' : ''}`}
            style={{ backgroundColor: color }}
          />
        ))}
      </div>
      <DispatchZoneCheckbox isSelected={zoneIsDispatchZoneInput} onValueChange={setZoneIsDispatchZoneInput} />
      {noOverlap && (
        // The new area's outline goes around the others instead of covering them.
        <Checkbox isSelected={noOverlap.on} onValueChange={noOverlap.set} size="sm" classNames={{ label: 'text-surface-light text-xs' }} data-testid="zone-no-overlap">
          Keep out of other areas
        </Checkbox>
      )}
      {error && <p className="mt-1 text-[11px] text-status-red">{error}</p>}
      <div className="flex gap-2 mt-2">
        <Button size="sm" radius="full" variant="flat" onPress={onCancel} className="flex-1">
          Cancel
        </Button>
        <Button
          size="sm"
          radius="full"
          onPress={confirm}
          className="flex-1 bg-accent hover:bg-accent/90 text-accent-foreground"
        >
          Confirm
        </Button>
      </div>
    </div>
  );
}
