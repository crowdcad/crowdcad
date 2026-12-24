'use client';

import { useEffect, useMemo, useState } from 'react';
import { Input } from '@heroui/react';
import { SettingsBlock } from '@/components/settings/blocks';
import { dbService } from '@/lib/services';
import type { Event, Venue } from '@/app/types';
import type { ServiceUser } from '@/lib/services';
import { FIELD_CLASSNAMES } from '@/components/ui/fieldClassNames';
import CrowdcadLoader from '@/components/ui/crowdcad-loader';

/** When each venue was last used, from your events (the newest event date per venue). */
function lastUsedByVenue(events: Event[]): Map<string, string> {
  const last = new Map<string, string>();
  for (const e of events) {
    const id = e.venue?.id;
    if (!id || !e.date) continue;
    const prev = last.get(id);
    if (!prev || e.date > prev) last.set(id, e.date);
  }
  return last;
}

function formatDay(date: string): string {
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date}T12:00:00` : date);
  if (Number.isNaN(d.getTime())) return date;
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function AdminVenuesSection({ currentUser }: { currentUser: ServiceUser }) {
  const [venues, setVenues] = useState<Venue[]>([]);
  const [lastUsed, setLastUsed] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [docs, events] = await Promise.all([
          dbService.queryCollection<Venue>('venues', [{ field: 'userId', op: '==', value: currentUser.uid }]),
          dbService.queryCollection<Event>('events', [{ field: 'userId', op: '==', value: currentUser.uid }]).catch(() => []),
        ]);
        setVenues(docs.map((d) => ({ ...(d.data as Venue), id: d.id })).sort((a, b) => (a.name || '').localeCompare(b.name || '')));
        setLastUsed(lastUsedByVenue(events.map((d) => d.data as Event)));
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [currentUser.uid]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return venues;
    return venues.filter((v) => (v.name || '').toLowerCase().includes(q));
  }, [venues, search]);

  const shared = venues.filter((v) => v.isOrgVenue).length;

  const toggleOrgVenue = async (venue: Venue) => {
    setUpdatingId(venue.id);
    try {
      await dbService.updateDocument('venues', venue.id, { isOrgVenue: !venue.isOrgVenue });
      setVenues((prev) => prev.map((v) => (v.id === venue.id ? { ...v, isOrgVenue: !v.isOrgVenue } : v)));
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <SettingsBlock
      title="Organization venues"
      description="Turn a venue on to put it in everyone's venue list."
      action={!loading && venues.length > 0 ? <span className="font-mono text-sm text-surface-faint">{shared} of {venues.length} shared</span> : undefined}
    >
      <Input aria-label="Search your venues"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search your venues"
        classNames={FIELD_CLASSNAMES}
        className="my-3 max-w-sm"
      />

      {loading ? (
        <CrowdcadLoader className="h-6 w-6 text-accent" />
      ) : (
        <div className="max-h-96 overflow-y-auto border-t border-surface-light">
          {filtered.map((venue) => {
            const on = Boolean(venue.isOrgVenue);
            const last = lastUsed.get(venue.id);
            return (
              <div key={venue.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-6 border-b border-surface-liner/60 py-3" data-testid="org-venue-row">
                <div className="min-w-0 truncate text-base font-semibold text-surface-light">{venue.name}</div>
                <div className="font-mono text-sm text-surface-faint">{last ? `Last used ${formatDay(last)}` : 'Not used yet'}</div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-label={`${venue.name}: ${on ? 'everyone' : 'only me'}`}
                  disabled={updatingId === venue.id}
                  onClick={() => toggleOrgVenue(venue)}
                  className="flex items-center justify-end gap-3 disabled:opacity-50"
                >
                  <span className={`w-20 text-right text-sm font-semibold uppercase tracking-wider ${on ? 'text-surface-light' : 'text-surface-faint'}`}>{on ? 'Everyone' : 'Only me'}</span>
                  <span aria-hidden className={`flex h-[22px] w-10 items-center border border-surface-light p-0.5 transition-colors ${on ? 'justify-end bg-surface-light' : 'justify-start bg-transparent'}`}>
                    <span className={`h-4 w-4 ${on ? 'bg-surface-deepest' : 'bg-surface-light'}`} />
                  </span>
                </button>
              </div>
            );
          })}
          {filtered.length === 0 && (
            <p className="py-3 text-sm text-surface-faint">
              {venues.length === 0 ? "You haven't created any venues yet." : 'No venues found.'}
            </p>
          )}
        </div>
      )}
    </SettingsBlock>
  );
}
