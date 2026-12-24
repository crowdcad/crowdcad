// components/modals/AddSupervisorModal.tsx
"use client";

import * as React from "react";
import {
  Autocomplete,
  AutocompleteItem,
  Button,
  Input,
  Select,
  SelectItem,
  Tooltip,
} from '@heroui/react';
import { findRosterPerson, rosterSuggestions, type RosterPerson } from "@/lib/roster";
import { staticSelectorButtonProps } from "@/lib/heroStatic";
import { CircleHelp } from "@/components/ui/icons";
import { Role } from "@/app/types";
import { useDispatchTerms } from "@/lib/dispatchVocabulary/context";
import { getNextTeamName } from "./addteammodal";
import { LABELED_FIELD_CLASSNAMES } from '@/components/ui/fieldClassNames';
import DropPanel, { PanelBody, PanelFooter, PanelHeader } from '@/components/ui/overlay/DropPanel';

type Props = {
  isOpen: boolean;
  onClose: () => void;

  // unify create/edit just like AddTeamModal
  mode?: "create" | "edit";
  /** Saves the form. Returning false (a refused save) leaves the dialog as it is; otherwise it closes, or resets for the next supervisor. */
  onSubmit: () => boolean | void | Promise<boolean | void>;
  titleOverride?: string;
  submitLabelOverride?: string;

  // existing bindings
  teamName: string;
  setTeamName: (v: string) => void;

  memberName: string;
  setMemberName: (v: string) => void;

  memberCert: string;
  setMemberCert: (v: string) => void;

  roles: Role[];

  /** Create mode: the event's supervisor names, oldest first. An empty call sign starts as the next one ("S1", then "S2"). */
  existingNames?: string[];
  /** The staff roster (admins): names are suggested from it, and picking one fills in their certification. */
  roster?: RosterPerson[];
};

export default function AddSupervisorModal({
  isOpen,
  onClose,
  mode = "create",
  onSubmit,
  titleOverride,
  submitLabelOverride,
  teamName,
  setTeamName,
  memberName,
  setMemberName,
  memberCert,
  setMemberCert,
  roles,
  existingNames,
  roster = [],
}: Props) {
  const { t } = useDispatchTerms();
  const [submitting, setSubmitting] = React.useState(false);

  // Suggest the next call sign each time the dialog opens empty, as Add Team does.
  const wasOpen = React.useRef(false);
  React.useEffect(() => {
    if (isOpen && !wasOpen.current && mode === "create" && existingNames && !teamName.trim()) {
      setTeamName(getNextTeamName(existingNames, "S1"));
    }
    wasOpen.current = isOpen;
  }, [isOpen, mode, existingNames, teamName, setTeamName]);

  const inputClassNames = LABELED_FIELD_CLASSNAMES;

  // A roster name also fills in that person's certification.
  const pickName = (name: string) => {
    setMemberName(name);
    const person = findRosterPerson(roster, name);
    const role = person?.licensure && roles.find((r) => r.name.toLowerCase() === person.licensure!.toLowerCase());
    if (role) setMemberCert(role.name);
  };

  const selectClassNames = {
    label: "text-surface-light mb-1",
    trigger: "rounded-large px-4 hover:bg-surface-deep data-[focus=true]:outline-none",
    value: "text-surface-light",
    popover: "bg-surface-deepest border border-surface-liner rounded-large",
    listbox: "p-1 [&_[data-hover=true]]:bg-surface-deep [&_[data-selected=true]]:bg-surface-deep",
  } as const;

  const title = titleOverride ?? (mode === "edit" ? t("Edit Supervisor") : t("Add New Supervisor"));
  const submitLabel = submitLabelOverride ?? (mode === "edit" ? t("Save Changes") : t("Save & close"));

  const canSubmit = teamName.trim().length > 0;

  const commitSave = async (addAnother: boolean) => {
    if (submitting || !canSubmit) return;
    const saved = teamName.trim();
    let result: boolean | void;
    try {
      setSubmitting(true);
      result = await Promise.resolve(onSubmit());
    } finally {
      setSubmitting(false);
    }
    if (result === false) return;
    if (addAnother) setTeamName(getNextTeamName([...(existingNames ?? []), saved], "S1"));
    else onClose();
  };

  return (
    <DropPanel isOpen={isOpen} onClose={onClose} width="lg">
        {(close) => (
          <>
            <PanelHeader>
              {title}
            </PanelHeader>

            <PanelBody className="space-y-3">
              <Input
                label={
                  <span className="inline-flex items-center gap-1">
                    {t("Supervisor Call Sign")}
                    <Tooltip content="The radio call sign this supervisor unit will be identified by on the dispatch interface, not a person's name." placement="top">
                      <CircleHelp className="w-3.5 h-3.5 text-surface-faint" />
                    </Tooltip>
                  </span>
                }
                labelPlacement="inside"
                variant="flat"
                size="lg"
                radius="lg"
                classNames={inputClassNames}
                value={teamName}
                onValueChange={setTeamName}
                aria-label="Supervisor Call Sign"
                isRequired
              />

              {/* Roster names drop down once something is typed; any other name is kept as typed. */}
              <Autocomplete
                clearButtonProps={{ 'aria-label': 'Clear' }}
                label={t("Supervisor Name (optional)")}
                labelPlacement="inside"
                variant="flat"
                size="lg"
                radius="lg"
                allowsCustomValue
                menuTrigger="input"
                inputValue={memberName}
                // No selected item: picking a roster name would otherwise empty the box (see addteammodal).
                selectedKey={null}
                onInputChange={pickName}
                onSelectionChange={(key) => {
                  const picked = key !== null ? roster.find((p) => p.id === String(key)) : undefined;
                  if (picked) pickName(picked.name);
                }}
                items={rosterSuggestions(roster, memberName)}
                inputProps={{ classNames: inputClassNames }}
                selectorButtonProps={staticSelectorButtonProps}
                classNames={{ selectorButton: "hidden" }}
                isClearable={false}
                listboxProps={{ emptyContent: null }}
                aria-label="Supervisor Name"
              >
                {(p) => (
                  <AutocompleteItem key={p.id} textValue={p.name} description={p.licensure || undefined}>
                    {p.name}
                  </AutocompleteItem>
                )}
              </Autocomplete>

              <Select
                label={t("Certification (optional)")}
                labelPlacement="inside"
                variant="flat"
                size="lg"
                radius="lg"
                classNames={selectClassNames}
                selectedKeys={memberCert ? new Set([memberCert]) : new Set()}
                onSelectionChange={(keys) => {
                  const val = Array.from(keys)[0] as string | undefined;
                  setMemberCert(val ?? "");
                }}
                aria-label="Certification"
              >
                {roles.map((role) => (
                  <SelectItem key={role.name} aria-label={role.fullName} textValue={role.fullName}>
                    {role.name}
                  </SelectItem>
                ))}
              </Select>
            </PanelBody>

            <PanelFooter className="flex justify-end gap-2">
              <Button
                onPress={() => { close(); onClose(); }}
                className="px-4 py-2 hover:bg-status-red/10 border border-status-red text-status-red"
                variant="bordered"
                radius="lg"
              >
                {t("Cancel")}
              </Button>
              {mode === "create" && (
                <Button
                  onPress={() => void commitSave(true)}
                  isDisabled={submitting || !canSubmit}
                  variant="flat"
                  radius="lg"
                  className="px-4 py-2 text-surface-light bg-default/40 hover:bg-default/60"
                  data-testid="supervisor-save-add-another"
                >
                  {t("Save & add another")}
                </Button>
              )}
              <Button
                onPress={() => void commitSave(false)}
                radius="lg"
                className="px-4 py-2 bg-accent hover:bg-accent/90 text-accent-foreground"
                isDisabled={submitting || !canSubmit}
              >
                {submitLabel}
              </Button>
            </PanelFooter>
          </>
        )}
    </DropPanel>
  );
}
