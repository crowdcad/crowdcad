'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Autocomplete, AutocompleteItem, Button, Input, Textarea } from '@heroui/react';
import { Pencil, Plus, Trash2, Upload } from '@/components/ui/icons';
import { useAuth } from '@/hooks/useauth';
import { useAdmin } from '@/hooks/useAdmin';
import { useCertifications } from '@/hooks/useCertifications';
import LoadingScreen from '@/components/ui/loading-screen';
import { useCachedState } from '@/lib/pageCache';
import FormModal from '@/components/ui/overlay/FormPanel';
import RosterImportModal from '@/components/modals/rosterimportmodal';
import { staticSelectorButtonProps } from '@/lib/heroStatic';
import { useConfirmDialog } from '@/components/ui/confirmdialog';
import { LIST_SEARCH_CLASSNAMES, MODAL_FIELD_CLASSNAMES } from '@/components/ui/fieldClassNames';
import { deleteRosterPerson, listRoster, myRosterEntry, saveRosterPerson, type RosterFields, type RosterPerson } from '@/lib/roster';

const EMPTY: RosterFields = { name: '', licensure: '', eventsStaffed: 0, region: '', email: '', phone: '', notes: '' };

/**
 * The organization's staff roster (src/lib/roster.ts): admins see and edit everyone; anyone else signed in sees
 * only their own entry (found by their sign-in email), read-only and without notes.
 */
export default function RosterPage() {
  const router = useRouter();
  const { user, ready } = useAuth();
  const { isAdmin, loading: adminLoading } = useAdmin();
  const { certifications } = useCertifications();
  const { confirm, dialog } = useConfirmDialog();
  const uid = user?.uid ?? null;
  // The last list shows at once on a return visit while it reloads underneath; "Loading…" only the first time.
  const [people, setPeople, hadPeople] = useCachedState<RosterPerson[]>(uid && `roster:people:${uid}`, []);
  const [loading, setLoading] = useState(!hadPeople);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<{ id: string | null; fields: RosterFields } | null>(null);
  const [error, setError] = useState('');
  const [importing, setImporting] = useState(false);
  // The person shown in the side panel on a wide screen.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // A non-admin's own entry: undefined while loading, null when they aren't on the roster.
  const [mine, setMine] = useCachedState<RosterPerson | null | undefined>(uid && `roster:mine:${uid}`, undefined);

  useEffect(() => {
    if (ready && !user) {
      sessionStorage.setItem('redirectPath', '/roster');
      router.push('/?login=true&error=auth');
    }
  }, [user, ready, router]);

  const load = useCallback(async () => {
    try {
      setPeople(await listRoster());
    } finally {
      setLoading(false);
    }
  }, [setPeople]);
  useEffect(() => {
    if (adminLoading || !user) return;
    if (isAdmin) void load();
    else
      myRosterEntry(user.email)
        .then(setMine)
        .catch(() => setMine(null));
  }, [isAdmin, adminLoading, user, load, setMine]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return people;
    return people.filter((p) => [p.name, p.licensure, p.region, p.email, p.phone, p.notes].some((v) => v?.toLowerCase().includes(q)));
  }, [people, search]);

  if (!ready || adminLoading) return <LoadingScreen label="Loading…" />;
  if (!user) return <LoadingScreen label="Loading…" />;
  if (!isAdmin) return <OwnRosterEntry person={mine} email={user.email} />;

  const set = (patch: Partial<RosterFields>) => setEditing((e) => (e ? { ...e, fields: { ...e.fields, ...patch } } : e));
  const save = async () => {
    if (!editing) return;
    if (!editing.fields.name.trim()) {
      setError('Enter a name.');
      return;
    }
    await saveRosterPerson(editing.id, editing.fields);
    setEditing(null);
    await load();
  };
  const remove = (p: RosterPerson) =>
    confirm({
      title: 'Remove from roster?',
      message: `Remove ${p.name} from the roster? Events they staffed are not changed.`,
      confirmLabel: 'Remove',
      onConfirm: async () => {
        await deleteRosterPerson(p.id);
        setPeople((all) => all.filter((x) => x.id !== p.id));
      },
    });
  const open = (p?: RosterPerson) => {
    setError('');
    setEditing(
      p
        ? { id: p.id, fields: { name: p.name, licensure: p.licensure ?? '', eventsStaffed: p.eventsStaffed ?? 0, region: p.region ?? '', email: p.email ?? '', phone: p.phone ?? '', notes: p.notes ?? '' } }
        : { id: null, fields: { ...EMPTY } }
    );
  };

  return (
    // A fixed-height page: the table scrolls under its own sticky header.
    <main className="flex h-[calc(100dvh-3.5rem)] flex-col bg-surface-deepest px-4 pb-6 pt-8 text-surface-light md:px-8">
      <div className="mx-auto flex min-h-0 w-full max-w-[1600px] flex-1 flex-col">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <h1 className="text-3xl font-bold">Roster</h1>
          <div className="flex flex-wrap gap-2">
            <Button radius="lg" variant="flat" startContent={<Upload className="h-4 w-4" />} onPress={() => setImporting(true)} data-testid="roster-import-open">
              Import CSV
            </Button>
            <Button radius="lg" className="bg-accent text-surface-light" startContent={<Plus className="h-4 w-4" />} onPress={() => open()} data-testid="roster-add">
              Add person
            </Button>
          </div>
        </div>
        <Input value={search} onValueChange={setSearch} placeholder="Search name, licensure, region, contact or notes" classNames={LIST_SEARCH_CLASSNAMES} aria-label="Search the roster" />

        {loading ? (
          <p className="text-surface-faint">Loading…</p>
        ) : shown.length === 0 ? (
          <p className="text-surface-faint">{people.length ? 'No one matches.' : 'No one on the roster yet.'}</p>
        ) : (
          <div className="flex min-h-0 flex-1 items-start gap-4">
          {/* Phones: one stacked entry per person instead of the wide table. */}
          <ul className="max-h-full min-w-0 flex-1 overflow-y-auto border border-surface-liner md:hidden" data-testid="roster-list-phone">
            {shown.map((p) => (
              <li key={p.id} className="flex items-start gap-2 border-b border-surface-liner px-3 py-2.5 last:border-b-0">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{p.name}</div>
                  <div className="text-sm text-surface-faint">
                    {[p.licensure, p.region, `${p.eventsStaffed ?? 0} events`].filter(Boolean).join(' · ')}
                  </div>
                  {(p.email || p.phone) && (
                    <div className="flex flex-wrap gap-x-4 text-sm">
                      {p.email && <a className="break-all text-accent" href={`mailto:${p.email}`}>{p.email}</a>}
                      {p.phone && <a className="whitespace-nowrap text-accent" href={`tel:${p.phone}`}>{p.phone}</a>}
                    </div>
                  )}
                  {p.notes && <p className="mt-0.5 line-clamp-2 text-sm text-surface-faint">{p.notes}</p>}
                </div>
                <Button isIconOnly size="sm" variant="light" aria-label={`Edit ${p.name}`} onPress={() => open(p)}>
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button isIconOnly size="sm" variant="light" className="text-surface-faint hover:text-status-red" aria-label={`Remove ${p.name}`} onPress={() => remove(p)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
          <div className="hidden max-h-full min-w-0 flex-1 overflow-auto border border-surface-liner md:block" data-testid="roster-list">
            <table className="w-full min-w-[760px] border-separate border-spacing-0 text-left text-sm [&_td]:border-t [&_td]:border-surface-liner">
              <thead className="sticky top-0 z-[2] bg-surface-deep text-xs uppercase tracking-wider text-surface-faint">
                <tr>
                  <th className="w-44 px-3 py-2 font-semibold">Name</th>
                  <th className="w-24 px-3 py-2 font-semibold">Licensure</th>
                  <th className="px-3 py-2 text-right font-semibold">Events</th>
                  <th className="px-3 py-2 font-semibold">City / region</th>
                  <th className="px-3 py-2 font-semibold">Contact</th>
                  <th className="px-3 py-2 font-semibold">Notes</th>
                  <th className="w-20 px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => (
                  <tr
                    key={p.id}
                    className={`cursor-pointer hover:bg-surface-deep/60 ${selectedId === p.id ? 'bg-accent/10' : ''}`}
                    onClick={() => setSelectedId(p.id)}
                    aria-selected={selectedId === p.id}
                    data-testid="roster-row"
                  >
                    <td className="px-3 py-2 text-base font-semibold">
                      <button type="button" className="text-left hover:underline" onClick={() => setSelectedId(p.id)}>
                        {p.name}
                      </button>
                    </td>
                    <td className="px-3 py-2">{p.licensure}</td>
                    <td className="px-3 py-2 text-right font-mono">{p.eventsStaffed ?? 0}</td>
                    <td className="px-3 py-2">{p.region}</td>
                    <td className="px-3 py-2">
                      <span className="flex flex-wrap gap-x-4">
                        {p.email && (
                          <a className="whitespace-nowrap text-accent" href={`mailto:${p.email}`}>
                            {p.email}
                          </a>
                        )}
                        {p.phone && (
                          <a className="whitespace-nowrap text-accent" href={`tel:${p.phone}`}>
                            {p.phone}
                          </a>
                        )}
                      </span>
                    </td>
                    <td className="max-w-[18rem] px-3 py-2 text-surface-faint">
                      <span className="block truncate" title={p.notes}>
                        {p.notes}
                      </span>
                    </td>
                    <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-1">
                        <Button isIconOnly size="sm" variant="light" aria-label={`Edit ${p.name}`} onPress={() => open(p)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button isIconOnly size="sm" variant="light" className="text-surface-faint hover:text-status-red" aria-label={`Remove ${p.name}`} onPress={() => remove(p)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Wide screens: the selected person in full (notes are cut short in the table). */}
          <RosterDetail person={people.find((p) => p.id === selectedId) ?? null} onEdit={open} />
          </div>
        )}
      </div>

      <FormModal isOpen={!!editing} onClose={() => setEditing(null)} title={editing?.id ? 'Edit person' : 'Add person'} onSubmit={save} formTestId="roster-form">
        {editing && (
          <div className="flex flex-col gap-3">
            <Input label="Name" isRequired autoFocus classNames={MODAL_FIELD_CLASSNAMES} value={editing.fields.name} onValueChange={(name) => set({ name })} isInvalid={!!error} errorMessage={error} maxLength={80} data-testid="roster-name" />
            <div className="grid grid-cols-2 gap-3">
              {/* Typed freely, or picked from the licenses in Settings. */}
              <Autocomplete
                label="Licensure"
                allowsCustomValue
                inputValue={editing.fields.licensure ?? ''}
                onInputChange={(licensure) => set({ licensure: licensure.slice(0, 40) })}
                onSelectionChange={(key) => key !== null && set({ licensure: String(key) })}
                inputProps={{ classNames: MODAL_FIELD_CLASSNAMES }}
                selectorButtonProps={staticSelectorButtonProps}
                defaultItems={certifications.map((c) => ({ key: c }))}
                data-testid="roster-licensure"
              >
                {(item) => <AutocompleteItem key={item.key}>{item.key}</AutocompleteItem>}
              </Autocomplete>
              <Input label="Events staffed" type="number" min={0} classNames={MODAL_FIELD_CLASSNAMES} value={String(editing.fields.eventsStaffed ?? 0)} onValueChange={(v) => set({ eventsStaffed: Number(v) || 0 })} />
            </div>
            <Input label="City / region" classNames={MODAL_FIELD_CLASSNAMES} value={editing.fields.region} onValueChange={(region) => set({ region })} maxLength={80} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Email" type="email" classNames={MODAL_FIELD_CLASSNAMES} value={editing.fields.email} onValueChange={(email) => set({ email })} maxLength={120} />
              <Input label="Phone" type="tel" classNames={MODAL_FIELD_CLASSNAMES} value={editing.fields.phone} onValueChange={(phone) => set({ phone })} maxLength={40} />
            </div>
            <Textarea label="Notes" classNames={MODAL_FIELD_CLASSNAMES} value={editing.fields.notes} onValueChange={(notes) => set({ notes })} maxLength={1000} minRows={2} />
          </div>
        )}
      </FormModal>
      <RosterImportModal isOpen={importing} onClose={() => setImporting(false)} roster={people} onImported={() => void load()} />
      {dialog}
    </main>
  );
}

/** The side panel on a wide screen: one person's whole entry, with Edit. */
function RosterDetail({ person, onEdit }: { person: RosterPerson | null; onEdit: (p: RosterPerson) => void }) {
  return (
    <aside className="hidden max-h-full w-80 shrink-0 overflow-y-auto border border-surface-liner bg-surface-deep/50 xl:block" aria-label="Selected person" data-testid="roster-detail">
      {!person ? (
        <p className="px-4 py-6 text-sm text-surface-faint">Select someone to see their whole entry.</p>
      ) : (
        <>
          <div className="flex items-start justify-between gap-2 border-b border-surface-liner px-4 py-3">
            <div className="min-w-0">
              <div className="truncate text-xl font-bold">{person.name}</div>
              <div className="text-sm text-surface-faint">{[person.licensure, person.region].filter(Boolean).join(' · ') || 'No licensure or region'}</div>
            </div>
            <Button size="sm" variant="flat" radius="lg" startContent={<Pencil className="h-3.5 w-3.5" />} onPress={() => onEdit(person)}>
              Edit
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-px border-b border-surface-liner bg-surface-liner">
            <div className="bg-surface-deepest px-4 py-2">
              <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-surface-faint">Events staffed</div>
              <div className="font-mono text-2xl font-bold">{person.eventsStaffed ?? 0}</div>
            </div>
            <div className="bg-surface-deepest px-4 py-2">
              <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-surface-faint">Licensure</div>
              <div className="truncate text-lg font-semibold">{person.licensure || '–'}</div>
            </div>
          </div>
          <dl className="flex flex-col gap-2 px-4 py-3 text-sm">
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-[0.1em] text-surface-faint">Email</dt>
              <dd>{person.email ? <a className="text-accent" href={`mailto:${person.email}`}>{person.email}</a> : '–'}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-[0.1em] text-surface-faint">Phone</dt>
              <dd>{person.phone ? <a className="text-accent" href={`tel:${person.phone}`}>{person.phone}</a> : '–'}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-[0.1em] text-surface-faint">Notes</dt>
              <dd className="whitespace-pre-wrap text-surface-light">{person.notes || '–'}</dd>
            </div>
          </dl>
        </>
      )}
    </aside>
  );
}

/** What a non-admin sees: their own entry, read-only (no notes; only an admin can change it). */
function OwnRosterEntry({ person, email }: { person: RosterPerson | null | undefined; email: string | null | undefined }) {
  const rows: [string, React.ReactNode][] = person
    ? [
        ['Name', person.name],
        ['Licensure', person.licensure || '–'],
        ['Events staffed', String(person.eventsStaffed ?? 0)],
        ['City / region', person.region || '–'],
        ['Email', person.email || '–'],
        ['Phone', person.phone || '–'],
      ]
    : [];
  return (
    <main className="min-h-[calc(100vh-3.5rem)] bg-surface-deepest px-4 pb-10 pt-8 text-surface-light md:px-8">
      <div className="mx-auto max-w-[720px]">
        <h1 className="mb-4 text-3xl font-bold">Roster</h1>
        {person === undefined ? (
          <p className="text-surface-faint">Loading…</p>
        ) : person === null ? (
          <p className="text-surface-faint" data-testid="roster-own-missing">
            No one on the roster has your email{email ? ` (${email})` : ''}.
          </p>
        ) : (
          <dl className="grid grid-cols-[10rem_1fr] border border-surface-liner text-sm" data-testid="roster-own">
            {rows.map(([label, value]) => (
              <React.Fragment key={label}>
                <dt className="border-t border-surface-liner bg-surface-deep px-3 py-2 text-xs uppercase tracking-wider text-surface-faint first:border-t-0">{label}</dt>
                <dd className="border-t border-surface-liner px-3 py-2 [&:nth-child(2)]:border-t-0">{value}</dd>
              </React.Fragment>
            ))}
          </dl>
        )}
      </div>
    </main>
  );
}
