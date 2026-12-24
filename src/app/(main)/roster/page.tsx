'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Autocomplete, AutocompleteItem, Button, Input, Select, SelectItem, Textarea } from '@heroui/react';
import { AddRow, TextAction } from '@/components/settings/blocks';
import { Pencil, Trash2 } from '@/components/ui/icons';
import { useAuth } from '@/hooks/useauth';
import { useAdmin } from '@/hooks/useAdmin';
import { usePermissions } from '@/hooks/usePermissions';
import { applyRoleToAccount, isRole, ROLE_LABELS, ROLES } from '@/lib/roles';
import { useCertifications } from '@/hooks/useCertifications';
import LoadingScreen from '@/components/ui/loading-screen';
import { useCachedState } from '@/lib/pageCache';
import FormModal from '@/components/ui/overlay/FormPanel';
import RosterImportModal from '@/components/modals/rosterimportmodal';
import { staticSelectorButtonProps } from '@/lib/heroStatic';
import { useConfirmDialog } from '@/components/ui/confirmdialog';
import { LIST_SEARCH_CLASSNAMES, MODAL_FIELD_CLASSNAMES } from '@/components/ui/fieldClassNames';
import { deleteRosterPerson, listRoster, myRosterEntry, saveRosterPerson, type RosterFields, type RosterPerson } from '@/lib/roster';
import { useIsMobile } from '@/hooks/use-mobile';

const EMPTY: RosterFields = { name: '', licensure: '', eventsStaffed: 0, region: '', email: '', phone: '', notes: '', role: 'responder' };

const roleLabel = (role: string | undefined) => (isRole(role) ? ROLE_LABELS[role] : '');

/**
 * The organization's staff roster (src/lib/roster.ts): admins see and edit everyone; a role with "See the whole
 * roster" (src/lib/roles.ts) sees everyone, read-only and without notes; anyone else signed in sees only their
 * own entry (found by their sign-in email).
 */
export default function RosterPage() {
  const router = useRouter();
  const { user, ready } = useAuth();
  const { isAdmin, loading: adminLoading } = useAdmin();
  // Columns the table shows at this width, so the Add person row spans exactly those (a wider span makes
  // empty columns and squeezes the rest into part of the width).
  const isLg = !useIsMobile(1024);
  const is2xl = !useIsMobile(1536);
  const rosterColumns = 3 + (isLg ? 3 : 0) + (isAdmin ? 1 + (is2xl ? 1 : 0) : 0);
  const { can, loading: permissionsLoading } = usePermissions();
  const seesAll = isAdmin || can('viewRoster');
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
      setPeople(await listRoster({ readOnly: !isAdmin }));
    } finally {
      setLoading(false);
    }
  }, [setPeople, isAdmin]);
  useEffect(() => {
    if (adminLoading || permissionsLoading || !user) return;
    if (seesAll) void load();
    else
      myRosterEntry(user.email)
        .then(setMine)
        .catch(() => setMine(null));
  }, [seesAll, adminLoading, permissionsLoading, user, load, setMine]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return people;
    return people.filter((p) => [p.name, p.licensure, p.region, p.email, p.phone, p.notes].some((v) => v?.toLowerCase().includes(q)));
  }, [people, search]);

  if (!ready || adminLoading || permissionsLoading) return <LoadingScreen label="Loading…" />;
  if (!user) return <LoadingScreen label="Loading…" />;
  if (!seesAll) return <OwnRosterEntry person={mine} email={user.email} />;

  const set = (patch: Partial<RosterFields>) => setEditing((e) => (e ? { ...e, fields: { ...e.fields, ...patch } } : e));
  const save = async () => {
    if (!editing) return;
    if (!editing.fields.name.trim()) {
      setError('Enter a name.');
      return;
    }
    await saveRosterPerson(editing.id, editing.fields);
    // A role changed here goes on the person's account too, when one has this email.
    const before = editing.id ? people.find((p) => p.id === editing.id)?.role : undefined;
    const role = editing.fields.role;
    if (editing.fields.email && isRole(role) && role !== before) await applyRoleToAccount(editing.fields.email, role).catch(() => {});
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
        ? { id: p.id, fields: { name: p.name, licensure: p.licensure ?? '', eventsStaffed: p.eventsStaffed ?? 0, region: p.region ?? '', email: p.email ?? '', phone: p.phone ?? '', notes: p.notes ?? '', role: p.role ?? '' } }
        : { id: null, fields: { ...EMPTY } }
    );
  };

  return (
    // A fixed-height page: the table scrolls under its own sticky header.
    <main className="flex h-[calc(100dvh-3.5rem)] flex-col bg-surface-deepest px-4 pb-6 pt-8 text-surface-light md:px-8">
      <div className="mx-auto flex min-h-0 w-full max-w-[1600px] flex-1 flex-col">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <h1 className="text-3xl font-bold">Roster</h1>
          {isAdmin && (
            <TextAction onClick={() => setImporting(true)} data-testid="roster-import-open">
              Import CSV
            </TextAction>
          )}
        </div>
        <Input value={search} onValueChange={setSearch} placeholder="Search name, licensure, region, contact or notes" classNames={LIST_SEARCH_CLASSNAMES} aria-label="Search the roster" />

        {loading ? (
          <p className="text-surface-faint">Loading…</p>
        ) : shown.length === 0 ? (
          <div>
            <p className="py-3 text-surface-faint">{people.length ? 'No one matches.' : 'No one on the roster yet.'}</p>
            {isAdmin && (
              <AddRow className="border-t px-3" onClick={() => open()} data-testid="roster-add">
                Add person
              </AddRow>
            )}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 items-start gap-4">
          {/* Phones: one stacked entry per person instead of the wide table. */}
          <ul className="max-h-full min-w-0 flex-1 overflow-y-auto border border-surface-liner md:hidden" data-testid="roster-list-phone">
            {shown.map((p) => (
              <li key={p.id} className="flex items-start gap-2 border-b border-surface-liner px-3 py-2.5 last:border-b-0">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{p.name}</div>
                  <div className="text-sm text-surface-faint">
                    {[roleLabel(p.role), p.licensure, p.region, `${p.eventsStaffed ?? 0} events`].filter(Boolean).join(' · ')}
                  </div>
                  {(p.email || p.phone) && (
                    <div className="flex flex-wrap gap-x-4 text-sm">
                      {p.email && <a className="break-all text-accent" href={`mailto:${p.email}`}>{p.email}</a>}
                      {p.phone && <a className="whitespace-nowrap text-accent" href={`tel:${p.phone}`}>{p.phone}</a>}
                    </div>
                  )}
                  {p.notes && <p className="mt-0.5 line-clamp-2 text-sm text-surface-faint">{p.notes}</p>}
                </div>
                {isAdmin && (
                  <>
                    <Button isIconOnly size="sm" variant="light" aria-label={`Edit ${p.name}`} onPress={() => open(p)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button isIconOnly size="sm" variant="light" className="text-surface-faint hover:text-status-red" aria-label={`Remove ${p.name}`} onPress={() => remove(p)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </>
                )}
              </li>
            ))}
            {isAdmin && (
              <li className="sticky bottom-0 z-[2]">
                <AddRow className="border-b-0 border-t bg-surface-deepest px-3" onClick={() => open()} data-testid="roster-add-phone">
                  Add person
                </AddRow>
              </li>
            )}
          </ul>
          <div className="hidden max-h-full min-w-0 flex-1 overflow-y-auto overflow-x-hidden border border-surface-liner md:block" data-testid="roster-list">
            <table className="w-full table-fixed border-separate border-spacing-0 text-left text-sm [&_td]:border-t [&_td]:border-surface-liner">
              <thead className="sticky top-0 z-[2] bg-surface-deep text-xs uppercase tracking-wider text-surface-faint">
                <tr>
                  {/* Narrower screens keep Name, Role and Contact; licensure, events and region move under the name. */}
                  <th className="w-[32%] px-3 py-2 font-semibold lg:w-44">Name</th>
                  <th className="w-28 px-3 py-2 font-semibold">Role</th>
                  <th className="hidden w-24 px-3 py-2 font-semibold lg:table-cell">Licensure</th>
                  <th className="hidden w-20 px-3 py-2 text-right font-semibold lg:table-cell">Events</th>
                  <th className="hidden w-32 px-3 py-2 font-semibold lg:table-cell">Region</th>
                  <th className="px-3 py-2 font-semibold">Contact</th>
                  {isAdmin && <th className="hidden px-3 py-2 font-semibold 2xl:table-cell">Notes</th>}
                  {isAdmin && <th className="relative w-20 px-3 py-2"><span className="sr-only">Actions</span></th>}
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
                      <button type="button" className="block max-w-full truncate text-left hover:underline" onClick={() => setSelectedId(p.id)}>
                        {p.name}
                      </button>
                      <span className="block truncate text-xs font-normal text-surface-faint lg:hidden">
                        {[p.licensure, p.region, `${p.eventsStaffed ?? 0} events`].filter(Boolean).join(' · ')}
                      </span>
                    </td>
                    <td className="px-3 py-2" data-testid="roster-role">{roleLabel(p.role)}</td>
                    <td className="hidden truncate px-3 py-2 lg:table-cell">{p.licensure}</td>
                    <td className="hidden px-3 py-2 text-right font-mono lg:table-cell">{p.eventsStaffed ?? 0}</td>
                    <td className="hidden truncate px-3 py-2 lg:table-cell">{p.region}</td>
                    <td className="px-3 py-2">
                      <span className="flex min-w-0 flex-wrap gap-x-4">
                        {p.email && (
                          <a className="block max-w-full truncate text-accent" href={`mailto:${p.email}`} title={p.email}>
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
                    {isAdmin && <td className="hidden px-3 py-2 text-surface-faint 2xl:table-cell">
                      <span className="block truncate" title={p.notes}>
                        {p.notes}
                      </span>
                    </td>}
                    {isAdmin && <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-1">
                        <Button isIconOnly size="sm" variant="light" aria-label={`Edit ${p.name}`} onPress={() => open(p)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button isIconOnly size="sm" variant="light" className="text-surface-faint hover:text-status-red" aria-label={`Remove ${p.name}`} onPress={() => remove(p)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>}
                  </tr>
                ))}
              </tbody>
              {/* The table's last row adds a person; it stays at the bottom of the scroll box. */}
              {isAdmin && (
                <tfoot className="sticky bottom-0 z-[2]">
                  <tr>
                    <td colSpan={rosterColumns} className="bg-surface-deepest p-0">
                      <AddRow className="border-b-0 px-3" onClick={() => open()} data-testid="roster-add">
                        Add person
                      </AddRow>
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          {/* Wide screens: the selected person in full (notes are cut short in the table). */}
          <RosterDetail person={people.find((p) => p.id === selectedId) ?? null} onEdit={isAdmin ? open : undefined} />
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
                clearButtonProps={{ 'aria-label': 'Clear' }}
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
            <Input label="Region" classNames={MODAL_FIELD_CLASSNAMES} value={editing.fields.region} onValueChange={(region) => set({ region })} maxLength={80} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Email" type="email" classNames={MODAL_FIELD_CLASSNAMES} value={editing.fields.email} onValueChange={(email) => set({ email })} maxLength={120} />
              <Input label="Phone" type="tel" classNames={MODAL_FIELD_CLASSNAMES} value={editing.fields.phone} onValueChange={(phone) => set({ phone })} maxLength={40} />
            </div>
            <Select
              label="Role"
              classNames={{ trigger: MODAL_FIELD_CLASSNAMES.inputWrapper }}
              selectedKeys={editing.fields.role ? new Set([editing.fields.role]) : new Set<string>()}
              onSelectionChange={(keys) => set({ role: String(Array.from(keys as Set<string>)[0] ?? '') })}
              data-testid="roster-role-select"
            >
              {ROLES.map((r) => (
                <SelectItem key={r}>{ROLE_LABELS[r]}</SelectItem>
              ))}
            </Select>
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
function RosterDetail({ person, onEdit }: { person: RosterPerson | null; onEdit?: (p: RosterPerson) => void }) {
  return (
    <aside className="hidden max-h-full w-80 shrink-0 overflow-y-auto border border-surface-liner bg-surface-deep/50 xl:block" aria-label="Selected person" data-testid="roster-detail">
      {!person ? (
        <p className="px-4 py-6 text-sm text-surface-faint">Select someone to see their whole entry.</p>
      ) : (
        <>
          <div className="flex items-start justify-between gap-2 border-b border-surface-liner px-4 py-3">
            <div className="min-w-0">
              <div className="truncate text-xl font-bold">{person.name}</div>
              <div className="text-sm text-surface-faint">{[roleLabel(person.role), person.region].filter(Boolean).join(' · ') || 'No role or region'}</div>
            </div>
            {onEdit && (
              <TextAction onClick={() => onEdit(person)}>Edit</TextAction>
            )}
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
            {onEdit && (
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.1em] text-surface-faint">Notes</dt>
                <dd className="whitespace-pre-wrap text-surface-light">{person.notes || '–'}</dd>
              </div>
            )}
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
        ['Role', roleLabel(person.role) || '–'],
        ['Licensure', person.licensure || '–'],
        ['Events staffed', String(person.eventsStaffed ?? 0)],
        ['Region', person.region || '–'],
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
