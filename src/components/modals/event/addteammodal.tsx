// components/modals/AddTeamModal.tsx
"use client";

import * as React from "react";
import { X, Plus, CircleHelp } from "@/components/ui/icons";
import {
  Modal,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalFooter,
  Button,
  Input,
  Autocomplete,
  AutocompleteItem,
  Select,
  SelectItem,
  Checkbox,
  Tooltip,
} from "@heroui/react";
import { Role } from "@/app/types";
import { useDispatchTerms } from "@/lib/dispatchVocabulary/context";
import { LABELED_FIELD_CLASSNAMES } from '@/components/ui/fieldClassNames';
import { findRosterPerson, type RosterPerson } from '@/lib/roster';
import { staticSelectorButtonProps } from '@/lib/heroStatic';

export type TeamMemberDraft = { name: string; cert: string; lead: boolean };
export type TeamDraft = { name: string; members: TeamMemberDraft[] };

type Row = TeamMemberDraft & { id: number };

type Props = {
  isOpen: boolean;
  onClose: () => void;

  mode?: "create" | "edit";
  titleOverride?: string;
  submitLabelOverride?: string;

  roles: Role[]; // e.g., [{ name: "EMT", fullName: "Emergency Medical Technician" }, ...]

  // Names already in use this session. In edit mode the caller should exclude
  // the team currently being edited so renaming back to its own name is allowed.
  existingTeamNames: string[];

  // Edit mode only: the team being edited.
  initialTeam?: TeamDraft;

  // Called on every save (both "Save & add another" and "Save & close"/edit save).
  onSave: (team: TeamDraft, opts: { addAnother: boolean }) => void | Promise<void>;

  // The staff roster (admins): member names are suggested from it, and picking one fills in their certification.
  roster?: RosterPerson[];
};

let rowIdCounter = 0;
const nextRowId = () => ++rowIdCounter;

const emptyRow = (cert: string): Row => ({ id: nextRowId(), name: "", cert, lead: false });

const rowsFromMembers = (members: TeamMemberDraft[], trailingCert: string): Row[] => [
  ...members.map((m) => ({ ...m, id: nextRowId() })),
  emptyRow(trailingCert),
];

/**
 * "Medic 4" -> "Medic 5"; a name with no trailing integer gets " 1" appended;
 * no prior name in the session defaults to `first` ("Team 1"; supervisors use "S1").
 */
export function getNextTeamName(existingNames: string[], first = "Team 1"): string {
  if (existingNames.length === 0) return first;
  const last = existingNames[existingNames.length - 1].trim();
  const match = last.match(/^(.*?)(\d+)$/);
  if (match) {
    const [, prefix, digits] = match;
    return `${prefix}${parseInt(digits, 10) + 1}`;
  }
  return `${last} 1`;
}

export default function AddTeamModal({
  isOpen,
  onClose,
  mode = "create",
  titleOverride,
  submitLabelOverride,
  roles,
  existingTeamNames,
  initialTeam,
  onSave,
  roster = [],
}: Props) {
  const { t } = useDispatchTerms();
  const isEdit = mode === "edit";

  const [teamName, setTeamName] = React.useState("");
  const [rows, setRows] = React.useState<Row[]>([]);
  const [nameError, setNameError] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const stickyCertRef = React.useRef("");
  const nameInputRefs = React.useRef<Record<number, HTMLInputElement | null>>({});
  const focusMemberIdRef = React.useRef<number | null>(null);
  const wasOpenRef = React.useRef(false);
  // The member row whose roster suggestions are showing: Enter there picks a name, not a new row.
  const suggestingRowRef = React.useRef<number | null>(null);

  // Roster names for a member box: none until something is typed, then the closest few.
  const suggestionsFor = (typed: string) => {
    const q = typed.trim().toLowerCase();
    if (!q) return [];
    const starts = roster.filter((p) => p.name.toLowerCase().startsWith(q));
    const contains = roster.filter((p) => !p.name.toLowerCase().startsWith(q) && p.name.toLowerCase().includes(q));
    return [...starts, ...contains].filter((p) => p.name.toLowerCase() !== q).slice(0, 8);
  };
  const setMemberName = (id: number, name: string) => {
    const person = findRosterPerson(roster, name);
    const role = person?.licensure && roles.find((r) => r.name.toLowerCase() === person.licensure!.toLowerCase());
    updateRow(id, { name, ...(role ? { cert: role.name } : {}) });
  };

  const defaultCert = () => stickyCertRef.current || roles[0]?.name || "";

  const resetForNewTeam = (nextName: string, opts: { focusMember: boolean }) => {
    const row = emptyRow(defaultCert());
    setRows([row]);
    setTeamName(nextName);
    setNameError("");
    if (opts.focusMember) focusMemberIdRef.current = row.id;
  };

  // (Re-)initialize whenever the modal transitions closed -> open.
  React.useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      if (isEdit && initialTeam) {
        const cert = initialTeam.members[initialTeam.members.length - 1]?.cert || defaultCert();
        setTeamName(initialTeam.name);
        setRows(rowsFromMembers(initialTeam.members, cert));
        setNameError("");
      } else {
        resetForNewTeam(getNextTeamName(existingTeamNames), { focusMember: false });
      }
    }
    wasOpenRef.current = isOpen;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Focus a queued member row once it exists in the DOM (e.g. a newly appended row).
  React.useEffect(() => {
    if (focusMemberIdRef.current == null) return;
    const id = focusMemberIdRef.current;
    focusMemberIdRef.current = null;
    requestAnimationFrame(() => nameInputRefs.current[id]?.focus());
  }, [rows]);

  const updateRow = (id: number, patch: Partial<TeamMemberDraft>) => {
    setRows((current) => current.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeRow = (id: number) => {
    setRows((current) => {
      const next = current.filter((r) => r.id !== id);
      return next.length > 0 ? next : [emptyRow(defaultCert())];
    });
  };

  const handleNameKeyDown = (row: Row, idx: number) => (e: React.KeyboardEvent) => {
    if (e.key !== "Enter" || suggestingRowRef.current === row.id) return;
    e.preventDefault();
    const isLast = idx === rows.length - 1;
    if (isLast) {
      if (!row.name.trim()) return;
      const newRow = emptyRow(defaultCert());
      focusMemberIdRef.current = newRow.id;
      setRows((current) => [...current, newRow]);
    } else {
      const nextRow = rows[idx + 1];
      nameInputRefs.current[nextRow.id]?.focus();
    }
  };

  const commitSave = async (addAnother: boolean) => {
    if (submitting) return;
    const trimmedName = teamName.trim();
    if (!trimmedName) {
      setNameError(t("Please enter a team name."));
      return;
    }
    const isDuplicate = existingTeamNames.some(
      (n) => n.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (isDuplicate) {
      setNameError(t("Team name already used."));
      return;
    }

    const members: TeamMemberDraft[] = rows
      .filter((r) => r.name.trim())
      .map((r) => ({ name: r.name.trim(), cert: r.cert || defaultCert(), lead: r.lead }));

    try {
      setSubmitting(true);
      await Promise.resolve(onSave({ name: trimmedName, members }, { addAnother }));
    } finally {
      setSubmitting(false);
    }

    if (addAnother) {
      resetForNewTeam(getNextTeamName([...existingTeamNames, trimmedName]), { focusMember: true });
    } else {
      onClose();
    }
  };

  const inputClassNames = LABELED_FIELD_CLASSNAMES;

  // The trigger matches the name box; the list is HeroUI's own.
  const selectClassNames = {
    trigger:
      "rounded-large px-3 hover:bg-surface-deep data-[focus=true]:outline-none",
    value: "text-surface-light",
  } as const;
  // Name, certification, then Lead and remove close together.
  const rowGrid = "grid grid-cols-[minmax(0,1fr)_7.5rem_2.75rem_1.75rem] items-center gap-x-2";

  const title = titleOverride ?? (isEdit ? t("Edit Team") : t("Add New Team"));

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      placement="top-center"
      backdrop="opaque"
      hideCloseButton
      radius="lg"
      classNames={{
        base: "rounded-lg bg-surface-deepest text-surface-light mt-20",
        header: "pb-0",
        body: "py-4",
        footer: "pt-0",
      }}
    >
      <ModalContent>
        {(close) => (
          <>
            <ModalHeader className="text-2xl font-bold text-surface">
              {title}
            </ModalHeader>

            <ModalBody>
              <Input
                label={t("Team Name")}
                labelPlacement="inside"
                variant="flat"
                size="lg"
                radius="lg"
                classNames={inputClassNames}
                value={teamName}
                onValueChange={(v) => {
                  setTeamName(v);
                  if (nameError) setNameError("");
                }}
                isInvalid={!!nameError}
                errorMessage={nameError}
              />

              <div className="flex flex-col gap-2 mt-3">
                <div className={`${rowGrid} px-1 text-xs text-surface-faint`}>
                  <span>{t("Member name")}</span>
                  <span>{t("Certification")}</span>
                  <span className="inline-flex items-center justify-end gap-1">
                    {t("Lead")}
                    <Tooltip content="Marks this member as the team's point of contact for radio/dispatch communication." placement="top">
                      <CircleHelp className="w-3 h-3 text-surface-faint" />
                    </Tooltip>
                  </span>
                  <span />
                </div>

                {rows.map((row, idx) => (
                  <div key={row.id} className={rowGrid}>
                    {/* Roster names drop down once something is typed; any other name is kept as typed. */}
                    <Autocomplete
                      ref={(el: HTMLInputElement | null) => {
                        nameInputRefs.current[row.id] = el;
                      }}
                      aria-label={t("Member name")}
                      variant="flat"
                      size="md"
                      radius="lg"
                      allowsCustomValue
                      menuTrigger="input"
                      inputValue={row.name}
                      onInputChange={(v) => setMemberName(row.id, v)}
                      onSelectionChange={(key) => {
                        const picked = key !== null ? roster.find((p) => p.id === String(key)) : undefined;
                        if (picked) setMemberName(row.id, picked.name);
                      }}
                      onOpenChange={(open) => {
                        if (open) suggestingRowRef.current = row.id;
                        else if (suggestingRowRef.current === row.id) suggestingRowRef.current = null;
                      }}
                      items={suggestionsFor(row.name)}
                      inputProps={{ classNames: inputClassNames }}
                      selectorButtonProps={staticSelectorButtonProps}
                      classNames={{ selectorButton: "hidden" }}
                      isClearable={false}
                      listboxProps={{ emptyContent: null }}
                      onKeyDown={handleNameKeyDown(row, idx)}
                    >
                      {(p) => (
                        <AutocompleteItem key={p.id} textValue={p.name} description={p.licensure || undefined}>
                          {p.name}
                        </AutocompleteItem>
                      )}
                    </Autocomplete>

                    <Select
                      aria-label={t("Certification")}
                      variant="flat"
                      size="md"
                      radius="lg"
                      classNames={selectClassNames}
                      selectedKeys={row.cert ? new Set([row.cert]) : new Set()}
                      onSelectionChange={(keys) => {
                        const val = Array.from(keys)[0] as string | undefined;
                        updateRow(row.id, { cert: val ?? "" });
                        if (val) stickyCertRef.current = val;
                      }}
                    >
                      {roles.map((role) => (
                        <SelectItem
                          key={role.name}
                          aria-label={role.fullName}
                          textValue={role.fullName}
                        >
                          {role.name}
                        </SelectItem>
                      ))}
                    </Select>

                    <Checkbox
                      isSelected={row.lead}
                      onValueChange={(v) => updateRow(row.id, { lead: v })}
                      aria-label={t("Lead")}
                      className="m-0 justify-self-end p-0"
                      classNames={{ wrapper: "after:bg-accent" }}
                    />

                    <Button
                      isIconOnly
                      size="sm"
                      variant="light"
                      radius="full"
                      aria-label={t("Remove member")}
                      className="h-7 w-7 min-w-7 text-surface-faint hover:text-status-red"
                      onPress={() => removeRow(row.id)}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ))}

                <div className="flex items-center gap-3 pt-1">
                  <div className="flex-1 h-px bg-surface-liner" />
                  <Button
                    isIconOnly
                    size="sm"
                    radius="full"
                    variant="flat"
                    aria-label={t("Add member")}
                    className="shrink-0 text-surface-light bg-default/40 hover:bg-default/60"
                    onPress={() => {
                      const newRow = emptyRow(defaultCert());
                      focusMemberIdRef.current = newRow.id;
                      setRows((current) => [...current, newRow]);
                    }}
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                  <div className="flex-1 h-px bg-surface-liner" />
                </div>
              </div>
            </ModalBody>

            <ModalFooter className="flex justify-end gap-2">
              <Button
                onPress={() => {
                  close();
                  onClose();
                }}
                className="px-4 py-2 hover:bg-status-red/10 border border-status-red text-status-red"
                variant="bordered"
                radius="lg"
              >
                {t("Cancel")}
              </Button>

              {isEdit ? (
                <Button
                  onPress={() => commitSave(false)}
                  isDisabled={submitting}
                  radius="lg"
                  className="px-4 py-2 bg-accent hover:bg-accent/90 text-surface-light"
                >
                  {submitLabelOverride ?? t("Save Changes")}
                </Button>
              ) : (
                <>
                  <Button
                    onPress={() => commitSave(true)}
                    isDisabled={submitting}
                    variant="flat"
                    radius="lg"
                    className="px-4 py-2 text-surface-light bg-default/40 hover:bg-default/60"
                  >
                    {t("Save & add another")}
                  </Button>
                  <Button
                    onPress={() => commitSave(false)}
                    isDisabled={submitting}
                    radius="lg"
                    className="px-4 py-2 bg-accent hover:bg-accent/90 text-surface-light"
                  >
                    {submitLabelOverride ?? t("Save & close")}
                  </Button>
                </>
              )}
            </ModalFooter>
          </>
        )}
      </ModalContent>
    </Modal>
  );
}
