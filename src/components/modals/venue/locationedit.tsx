// components/modals/LocationEditModal.tsx
"use client";

import { LABELED_FIELD_CLASSNAMES } from '@/components/ui/fieldClassNames';
import * as React from "react";
import {
  Button,
  Checkbox,
  Input,
  Select,
  SelectItem,
} from '@heroui/react';
import Sheet, { SheetBody, SheetFooter, SheetHeader } from '@/components/ui/overlay/Sheet';

type Props = {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (name: string, layerIdx: number, isClinic: boolean) => void;
  initialName: string;
  initialLayerIdx: number;
  initialIsClinic?: boolean;
  layers: { name: string }[];
};

export default function LocationEditModal({
  isOpen,
  onClose,
  onSubmit,
  initialName,
  initialLayerIdx,
  initialIsClinic = false,
  layers,
}: Props) {
  const [name, setName] = React.useState(initialName);
  const [layerIdx, setLayerIdx] = React.useState(initialLayerIdx);
  const [isClinic, setIsClinic] = React.useState(initialIsClinic);

  React.useEffect(() => {
    setName(initialName);
    setLayerIdx(initialLayerIdx);
    setIsClinic(initialIsClinic);
  }, [initialName, initialLayerIdx, initialIsClinic]);

  const inputClassNames = LABELED_FIELD_CLASSNAMES;

  const selectClassNames = {
    label: "text-surface-light mb-1",
    trigger: "rounded-large px-4 hover:bg-surface-deep bg-surface-deep",
    value: "text-surface-light",
  } as const;

  const handleSubmit = () => {
    if (!name.trim()) return;
    onSubmit(name.trim(), layerIdx, isClinic);
    onClose();
  };

  const handleClose = () => {
    onClose();
    setName(initialName);
    setLayerIdx(initialLayerIdx);
    setIsClinic(initialIsClinic);
  };

  return (
    <Sheet isOpen={isOpen} onClose={handleClose} width="md" testId="location-edit-sheet">
        {() => (
          <>
            <SheetHeader>
              Edit Location
            </SheetHeader>

            <SheetBody>
              {/* Location name */}
              <Input
                label="Location name"
                labelPlacement="outside"
                variant="flat"
                color="default"
                size="lg"
                radius="lg"
                classNames={inputClassNames}
                value={name}
                onValueChange={setName}
                aria-label="Location name"
              />

              {/* Layer selection */}
              <Select
                label="Layer"
                labelPlacement="outside"
                variant="flat"
                color="default"
                size="lg"
                radius="lg"
                classNames={selectClassNames}
                selectedKeys={[layerIdx.toString()]}
                onSelectionChange={(keys) => {
                  const selected = Array.from(keys)[0] as string;
                  setLayerIdx(parseInt(selected));
                }}
              >
                {layers.map((layer, idx) => (
                  <SelectItem key={idx.toString()}>
                    {layer.name}
                  </SelectItem>
                ))}
              </Select>

              <Checkbox
                isSelected={isClinic}
                onValueChange={setIsClinic}
                size="sm"
                classNames={{ label: "text-surface-light text-sm" }}
              >
                Mark as Clinic
              </Checkbox>
            </SheetBody>

            <SheetFooter>
              <Button
                variant="flat"
                onPress={handleClose}
                className="flex-1"
              >
                Cancel
              </Button>
              <Button
                onPress={handleSubmit}
                className="flex-1 bg-accent hover:bg-accent/90 text-accent-foreground"
                isDisabled={!name.trim()}
              >
                Save
              </Button>
            </SheetFooter>
          </>
        )}
    </Sheet>
  );
}
