'use client';

import { Autocomplete, AutocompleteItem, Button, Input, Textarea } from '@heroui/react';
import { Trash2 } from '@/components/ui/icons';
import { AddRow, SettingsBlock } from '@/components/settings/blocks';
import AddressSearchInput from '@/components/geo/AddressSearchInput';
import type { PlaceResult } from '@/lib/geo/geocode';
import type { VenueLead } from '@/app/types';
import { useRoster } from '@/hooks/useRoster';
import { staticSelectorButtonProps } from '@/lib/heroStatic';

export interface VenueDetails {
  description: string;
  address: string;
  contactInfo: string;
  leads: VenueLead[];
}

const FIELD = {
  label: 'text-surface-light font-medium',
  inputWrapper: 'rounded-large px-4 hover:bg-surface-deep',
  input: 'text-surface-light outline-none focus:outline-none data-[focus=true]:outline-none',
};

/** A field inside a lead's row: no box until hovered or focused, so the rows read as a list. */
const ROW_FIELD = {
  inputWrapper: 'h-9 min-h-9 rounded-none bg-transparent px-2 shadow-none hover:bg-surface-deep group-data-[focus=true]:bg-surface-deep',
  input: FIELD.input,
};

/** Venue setup's description: the right half of the step, as tall as the step. */
export function VenueDescriptionField({ value, onChange }: { value: VenueDetails; onChange: (next: VenueDetails) => void }) {
  return (
    <Textarea
      label="Description"
      placeholder="What staff should know about this venue: entrances, the first aid room, radio channels"
      labelPlacement="outside"
      variant="flat"
      disableAutosize
      maxLength={1000}
      value={value.description}
      onValueChange={(description) => onChange({ ...value, description })}
      description={`${value.description.length} / 1000`}
      className="flex h-full min-h-[14rem] flex-col"
      classNames={{ ...FIELD, base: 'h-full', mainWrapper: 'flex-1 flex flex-col', inputWrapper: `${FIELD.inputWrapper} flex-1 !h-auto py-3`, input: `${FIELD.input} !h-full resize-none`, description: 'text-right text-surface-faint' }}
      data-testid="venue-description"
    />
  );
}

/**
 * Venue setup's details beside the description: what the venue's overview shows to everyone who can see it
 * (responders too). The address suggests real places, and the one picked is where the Map step opens.
 * Leads are rows like Settings', picked from the roster (supervisors first) or typed in.
 */
export default function VenueDetailsFields({
  value,
  onChange,
  onPlace,
}: {
  value: VenueDetails;
  onChange: (next: VenueDetails) => void;
  onPlace?: (place: PlaceResult | null) => void;
}) {
  const { roster } = useRoster();
  // Supervisors first, then everyone else on the roster.
  const people = [...roster].sort((a, b) => Number(b.role === 'supervisor') - Number(a.role === 'supervisor') || a.name.localeCompare(b.name));
  const set = (patch: Partial<VenueDetails>) => onChange({ ...value, ...patch });
  const setLead = (i: number, patch: Partial<VenueLead>) => set({ leads: value.leads.map((l, j) => (j === i ? { ...l, ...patch } : l)) });

  return (
    <div className="flex flex-col gap-5" data-testid="venue-details">
      <AddressSearchInput value={value.address} onChange={(address) => set({ address })} onPlace={(p) => onPlace?.(p)} classNames={FIELD} />
      <Input
        label="Contact info"
        placeholder="e.g., Front office (555) 555-0100"
        labelPlacement="outside"
        variant="flat"
        maxLength={200}
        value={value.contactInfo}
        onValueChange={(contactInfo) => set({ contactInfo })}
        classNames={FIELD}
      />

      <SettingsBlock title="Venue leads" description={value.leads.length === 0 ? "Responders see a lead's contact info on the venue's overview." : undefined}>
        {value.leads.length > 0 && (
          <div className="hidden gap-2 border-b border-surface-liner/60 px-2 py-1.5 text-xs font-semibold uppercase tracking-wider text-surface-faint sm:flex" aria-hidden="true">
            <span className="flex-[1.2]">Name</span>
            <span className="flex-1">Phone</span>
            <span className="flex-[1.3]">Email</span>
            <span className="w-8" />
          </div>
        )}
        {value.leads.map((lead, i) => (
          <div key={i} className="flex flex-wrap items-center gap-x-2 border-b border-surface-liner/60 py-1" data-testid="venue-lead">
            <Autocomplete
              clearButtonProps={{ 'aria-label': 'Clear' }}
              aria-label="Lead name"
              placeholder="Name"
              allowsCustomValue
              className="min-w-[10rem] flex-[1.2]"
              inputValue={lead.name}
              onInputChange={(name) => setLead(i, { name: name.slice(0, 80), rosterId: undefined })}
              onSelectionChange={(key) => {
                const p = people.find((x) => x.id === key);
                if (p) setLead(i, { name: p.name, rosterId: p.id, phone: p.phone ?? lead.phone, email: p.email ?? lead.email });
              }}
              inputProps={{ classNames: ROW_FIELD }}
              selectorButtonProps={staticSelectorButtonProps}
              defaultItems={people}
            >
              {(p) => (
                <AutocompleteItem key={p.id} textValue={p.name}>
                  {p.name}
                  {p.role === 'supervisor' ? <span className="ml-2 text-xs text-surface-faint">Supervisor</span> : null}
                </AutocompleteItem>
              )}
            </Autocomplete>
            <Input aria-label="Lead phone" placeholder="Phone" type="tel" maxLength={40} value={lead.phone ?? ''} onValueChange={(phone) => setLead(i, { phone })} classNames={ROW_FIELD} className="min-w-[8rem] flex-1" />
            <Input aria-label="Lead email" placeholder="Email" type="email" maxLength={120} value={lead.email ?? ''} onValueChange={(email) => setLead(i, { email })} classNames={ROW_FIELD} className="min-w-[10rem] flex-[1.3]" />
            <Button isIconOnly size="sm" variant="light" className="w-8 min-w-8 text-surface-faint hover:text-status-red" aria-label={`Remove lead ${lead.name || i + 1}`} onPress={() => set({ leads: value.leads.filter((_, j) => j !== i) })}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
        <AddRow onClick={() => set({ leads: [...value.leads, { name: '' }] })} data-testid="venue-add-lead">
          Add lead
        </AddRow>
      </SettingsBlock>
    </div>
  );
}

/** The details as saved: trimmed, empty leads dropped. */
export function cleanVenueDetails(d: VenueDetails): VenueDetails {
  return {
    description: d.description.trim(),
    address: d.address.trim(),
    contactInfo: d.contactInfo.trim(),
    leads: d.leads
      .map((l) => ({
        name: l.name.trim(),
        ...(l.phone?.trim() ? { phone: l.phone.trim() } : {}),
        ...(l.email?.trim() ? { email: l.email.trim().toLowerCase() } : {}),
        ...(l.rosterId ? { rosterId: l.rosterId } : {}),
      }))
      .filter((l) => l.name),
  };
}
