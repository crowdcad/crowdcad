// components/modals/ClinicWalkupModal.tsx
"use client";
import ChiefComplaintField from '@/components/ui/ChiefComplaintField';
import { MODAL_FIELD_CLASSNAMES } from '@/components/ui/fieldClassNames';
import FormModal from '@/components/ui/overlay/FormPanel';

import * as React from "react";
import {
  Input,
} from "@heroui/react";

import { Event } from "@/app/types";
import { useDispatchTerms } from "@/lib/dispatchVocabulary/context";
import { clinicWalkup } from "@/lib/newCall";

type ClinicCallState = {
  age: string;
  gender: string;
  chiefComplaint: string;
};

type Props = {
  isOpen: boolean;
  onClose: () => void;
  event?: Event | null;
  updateEvent: (data: Partial<Event>) => Promise<void>;

  clinicCall: ClinicCallState;
  setClinicCall: React.Dispatch<React.SetStateAction<ClinicCallState>>;

  formatAgeSex: (age?: string, gender?: string) => string;
  parseAgeSex: (raw: string) => { age: string; gender: string };
  clinicId?: string;
};

export default function ClinicWalkupModal({
  isOpen,
  onClose,
  event,
  updateEvent,
  clinicCall,
  setClinicCall,
  formatAgeSex,
  parseAgeSex,
  clinicId,
}: Props) {
  const { t } = useDispatchTerms();
  async function submit() {
    const cleanCall = clinicWalkup(event, { ...clinicCall, clinicId }, Date.now());

    await updateEvent({
      calls: [...(event?.calls || []), cleanCall],
    });

    setClinicCall({ age: "", gender: "", chiefComplaint: "" });
    onClose();
  }

  return (
    <FormModal
      isOpen={isOpen}
      onClose={onClose}
      title={t('Add Clinic Walkup')}
      onSubmit={submit}
      formTestId="clinic-walkup-modal"
    >
      <Input
        autoFocus
        label={t('Age/Sex')}
        labelPlacement="inside"
        variant="flat"
        color="default"
        size="lg"
        radius="lg"
        classNames={MODAL_FIELD_CLASSNAMES}
        value={formatAgeSex(clinicCall.age, clinicCall.gender)}
        onValueChange={(v) => {
          const { age, gender } = parseAgeSex(v);
          setClinicCall((prev) => ({ ...prev, age, gender }));
        }}
        aria-label="Age/Sex"
      />

      <ChiefComplaintField
        label={t('Chief Complaint')}
        size="lg"
        radius="lg"
        classNames={MODAL_FIELD_CLASSNAMES}
        value={clinicCall.chiefComplaint}
        onValueChange={(v) => setClinicCall((prev) => ({ ...prev, chiefComplaint: v }))}
      />
    </FormModal>
  );
}
