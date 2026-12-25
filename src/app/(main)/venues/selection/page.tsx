'use client';
import { LIST_SEARCH_CLASSNAMES } from '@/components/ui/fieldClassNames';
import { formatEventDate } from '@/lib/eventDate';

import { useRouter } from 'next/navigation';
import React, { useEffect, useState, useMemo, useRef } from 'react';
import { dbService, type Unsubscribe } from '@/lib/services';
import { deleteEvent } from '@/lib/records/client';
import type { Venue, Event } from '@/app/types';
import { eventPath, isEventEnded, isEventScheduled } from '@/lib/eventStatus';
import { useAuth } from '@/hooks/useauth';
import { ConfirmEmailNotice } from '@/components/auth/confirm-email';
import { useAdmin } from '@/hooks/useAdmin';
import { usePermissions } from '@/hooks/usePermissions';
import LoadingScreen from '@/components/ui/loading-screen';
import { useCachedState } from '@/lib/pageCache';
import { newEventCreatePath } from '@/lib/newEvent';
import { useIsMobile } from '@/hooks/use-mobile';
import ShareModal from '@/components/modals/sharemodal';
import { Dropdown, DropdownTrigger, DropdownMenu, DropdownItem, Input } from '@heroui/react';
import { useConfirmDialog } from '@/components/ui/confirmdialog';
import { MoreVertical, Edit, Trash2, Play, Search, ChevronLeft, Lock, Share2, Building2, MapPin } from '@/components/ui/icons';
import CrowdcadLoader from '@/components/ui/crowdcad-loader';
import VenuePreviewMap, { venueLayers, type MapPick } from '@/components/venues/venuepreviewmap';
import { isStandardPost, postName } from '@/lib/standardPosts';
import { WithPlus } from '@/components/settings/blocks';
import { toast } from 'react-toastify';
import { isPracticeEvent, withMember } from '@/extensions';

type Access = 'all' | 'mine' | 'shared' | 'org';
type Tab = 'events' | 'locations' | 'equipment';
type EventGroup = 'live' | 'upcoming' | 'drafts' | 'past';

const ACCESS: { key: Access; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'mine', label: 'Mine' },
  { key: 'shared', label: 'Shared' },
  { key: 'org', label: 'Org' },
];

const GROUPS: { key: EventGroup; label: string; color: string }[] = [
  { key: 'live', label: 'Live', color: 'text-status-green' },
  { key: 'upcoming', label: 'Upcoming', color: 'text-accent' },
  { key: 'drafts', label: 'Drafts', color: 'text-status-orange' },
  { key: 'past', label: 'Past', color: 'text-surface-faint' },
];

// Shared look: sticky section and table headers inside each scroll box.
const LABEL = 'text-xs font-semibold uppercase tracking-wider text-surface-faint';
const STICKY_HEAD = `sticky top-0 z-20 bg-surface-deep ${LABEL}`;

/** A section label in the venue list: sticky, on the page's own colour (no grey box beside the scrollbar). */
const LIST_LABEL = `sticky top-0 z-20 bg-surface-deepest ${LABEL}`;

const TABLE = 'w-full table-fixed border-separate border-spacing-0 text-left text-sm';

/**
 * A table whose grey header row stays put above its scrolling rows, so the scrollbar starts under the header
 * instead of beside it. The header is drawn once above the scroll box; inside it the same row is kept at no
 * height (it sets the columns, and screen readers still get it). Both reserve the scrollbar's gutter, so
 * the columns line up.
 */
function ScrollTable({ head, children, testId }: { head: React.ReactNode; children: React.ReactNode; testId?: string }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 overflow-y-hidden bg-surface-deep [scrollbar-gutter:stable]" aria-hidden="true">
        <table className={TABLE}>
          <thead>{head}</thead>
        </table>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
        <table className={TABLE} data-testid={testId}>
          <thead className="[&_th]:!h-0 [&_th]:!border-0 [&_th]:!py-0 [&_th]:!text-[0px] [&_th]:!leading-[0]">{head}</thead>
          {children}
        </table>
      </div>
    </div>
  );
}
// Text that acts as a button inside a list or table row.
const ROW_ACTION = 'text-xs font-semibold uppercase tracking-wider text-accent hover:underline underline-offset-2';

const timeOf = (e: Event) => new Date(e.date).getTime() || 0;

export default function VenueSelection() {
  const router = useRouter();
  // Venue and event setup are for computers: phones open venues and launch events already set up.
  const isPhone = useIsMobile();
  // Columns the events table shows at this width, so its full-width rows span exactly those (a wider span
  // makes empty columns and squeezes the rest into part of the width).
  const isXl = !useIsMobile(1280);
  const is2xl = !useIsMobile(1536);
  const eventColumns = 2 + (isPhone ? 0 : 2) + (isXl ? 1 : 0) + (is2xl ? 1 : 0);
  const { user, ready } = useAuth();
  const { can, loading: permissionsLoading } = usePermissions();
  // A role that can't open events gets the venues' overviews instead.
  const overviewOnly = !!user && !permissionsLoading && !can('viewEvents');
  useEffect(() => {
    if (overviewOnly) router.replace('/venues/overview');
  }, [overviewOnly, router]);
  const uid = user?.uid ?? null;
  // Each list starts from what it held last visit (src/lib/pageCache.ts) while the live queries catch up.
  const cacheKey = (name: string) => uid && `venues:${name}:${uid}`;
  const [venues, setVenues] = useCachedState<Venue[]>(cacheKey('venues'), []);
  const [loading, setLoading] = useState(true);
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const [selectedVenueId, setSelectedVenueId] = useState<string | null>(null);
  const [recentEvents, setRecentEvents] = useCachedState<Event[]>(cacheKey('events'), []);
  const [searchQuery, setSearchQuery] = useState('');
  const [access, setAccess] = useState<Access>('all');
  const [tab, setTab] = useState<Tab>('events');
  // The open tab's filter (events, locations or equipment); cleared on switching tabs.
  const [query, setQuery] = useState('');
  // The location or piece of equipment picked in the list or on the map.
  const [picked, setPicked] = useState<MapPick | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const [ownedVenuesList, setOwnedVenuesList] = useCachedState<Venue[]>(cacheKey('ownedVenues'), []);
  const [sharedVenuesList, setSharedVenuesList] = useCachedState<Venue[]>(cacheKey('sharedVenues'), []);
  const [orgVenuesList, setOrgVenuesList] = useCachedState<Venue[]>(cacheKey('orgVenues'), []);
  const [ownedEventsList, setOwnedEventsList] = useCachedState<Event[]>(cacheKey('ownedEvents'), []);
  const [sharedEventsList, setSharedEventsList] = useCachedState<Event[]>(cacheKey('sharedEvents'), []);
  const [orgEventsList, setOrgEventsList] = useCachedState<Event[]>(cacheKey('orgEvents'), []);
  const [isStartingEvent, setIsStartingEvent] = useState(false);
  const { isAdmin } = useAdmin();
  const [shareModalData, setShareModalData] = useState<{
    id: string;
    name: string;
    type: 'venues' | 'events';
    sharedWith: string[];
  } | null>(null);

  // Re-evaluates each event's Active/Ended status periodically so the
  // 1-hour-no-activity backup end (a pure function of wall-clock time, see
  // src/lib/eventStatus.ts) shows up here without needing a write.
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);

  const handleDeleteEvent = (eventId: string) =>
    confirm({
      title: 'Delete event?',
      message: "Are you sure you want to delete this event and everything recorded for it? This can't be undone.",
      confirmLabel: 'Delete event',
      onConfirm: async () => {
        // Everything kept for the event goes with it; an event on legal hold is refused (the dialog shows why).
        await deleteEvent(eventId, recentEvents.find((e) => e.id === eventId)?.name);
        setRecentEvents(prev => prev.filter(e => e.id !== eventId));
      },
    });

  const handleDeleteVenue = (venueId: string) =>
    confirm({
      title: 'Delete venue?',
      message: "Are you sure you want to delete this venue? This can't be undone.",
      confirmLabel: 'Delete venue',
      onConfirm: async () => {
        await dbService.deleteDocument('venues', venueId);
        setVenues(prev => prev.filter(v => v.id !== venueId));
        if (selectedVenueId === venueId) setSelectedVenueId(null);
      },
    });

  // Opens the event builder without writing anything: the event is created
  // only when setup finishes, so backing out leaves no empty event behind.
  const handleStartNewEvent = (venueId: string) => {
    if (!venues.some((v) => v.id === venueId)) {
      alert('Venue not found.');
      return;
    }
    setIsStartingEvent(true);
    router.push(newEventCreatePath(venueId));
  };

  const handleToggleOrgEvent = async (event: Event) => {
    try {
      await dbService.updateDocument('events', event.id, { isOrgEvent: !event.isOrgEvent });
      setRecentEvents(prev => prev.map(e => (e.id === event.id ? { ...e, isOrgEvent: !e.isOrgEvent } : e)));
    } catch (error) {
      console.error('Error updating event:', error);
      toast.error("Couldn't change the org event setting. Please try again.");
    }
  };

  // Only an event at an org venue can be an org event: members couldn't open the venue's map otherwise.
  // Turning it off is always allowed.
  const atOrgVenue = (event: Event) => {
    const id = event.venue?.id;
    const venue = id ? venues.find((v) => v.id === id) : undefined;
    return (venue ?? event.venue)?.isOrgVenue === true;
  };

  // Mirrors firestore.rules exactly, so a button is only ever enabled when
  // the write it triggers will actually succeed: venues/events can be
  // edited, deleted, or shared by their creator or a site admin — never by
  // any other member, org-venue or not. Starting a new event names the
  // *venue's* owner (not whoever clicks the button) as the event's owner,
  // so only the venue's own creator can currently start one there.
  const canManageVenue = (venue: Venue) => venue.userId === user?.uid || isAdmin;
  const canStartEventAt = (venue: Venue | undefined) => !!venue && venue.userId === user?.uid;
  const canManageEvent = (event: Event) => event.userId === user?.uid || isAdmin;

  useEffect(() => {
    if (!user) {
      setVenues([]);
      setRecentEvents([]);
      setLoading(false);
      return;
    }

    const listeners: Unsubscribe[] = [];
    setLoading(true);

    // 1. Owned Venues Listener
    listeners.push(dbService.subscribeToQuery<Venue>(
      'venues',
      [{ field: 'userId', op: '==', value: user.uid }],
      (snaps) => setOwnedVenuesList(snaps.map(s => ({ ...s.data, id: s.id } as Venue))),
    ));

    // 2. Shared Venues Listener
    if (user.email) {
      listeners.push(dbService.subscribeToQuery<Venue>(
        'venues',
        [{ field: 'sharedWith', op: 'array-contains', value: user.email }],
        (snaps) => setSharedVenuesList(snaps.map(s => ({ ...s.data, id: s.id } as Venue))),
      ));
    } else {
      setSharedVenuesList([]);
    }

    // 2b. Organization Venues Listener — admin-designated venues visible to everyone
    listeners.push(dbService.subscribeToQuery<Venue>(
      'venues',
      [{ field: 'isOrgVenue', op: '==', value: true }],
      (snaps) => setOrgVenuesList(snaps.map(s => ({ ...s.data, id: s.id } as Venue))),
    ));

    // 3. Owned Events Listener
    listeners.push(dbService.subscribeToQuery<Event>(
      'events',
      [{ field: 'userId', op: '==', value: user.uid }],
      (snaps) => setOwnedEventsList(snaps.map(s => ({ ...s.data, id: s.id } as Event))),
    ));

    // 4. Shared Events Listener
    if (user.email) {
      listeners.push(dbService.subscribeToQuery<Event>(
        'events',
        [{ field: 'sharedWith', op: 'array-contains', value: user.email }],
        (snaps) => setSharedEventsList(snaps.map(s => ({ ...s.data, id: s.id } as Event))),
      ));
    } else {
      setSharedEventsList([]);
    }

    // 5. Organization Events Listener — admin-designated events visible to
    // every org member, mirroring the Organization Venues listener above.
    listeners.push(dbService.subscribeToQuery<Event>(
      'events',
      [{ field: 'isOrgEvent', op: '==', value: true }],
      (snaps) => setOrgEventsList(snaps.map(s => ({ ...s.data, id: s.id } as Event))),
    ));

    // Cleanup incomplete drafts (One-time check on mount/user load)
    const cleanupIncompleteEvents = async () => {
      try {
        const drafts = await dbService.queryCollection<Partial<Event>>('events', [
          { field: 'userId', op: '==', value: user.uid },
          { field: 'status', op: '==', value: 'draft' },
        ]);
        const deletePromises = drafts
          .filter(snap => {
            const data = snap.data;
            if (!data?.name || data.name.trim() === '') {
              if (data?.createdAt) {
                const createdTime = new Date(data.createdAt as string).getTime();
                const now = Date.now();
                return (now - createdTime) > 5 * 60 * 1000;
              }
              return true;
            }
            return false;
          })
          .map(snap => dbService.deleteDocument('events', snap.id));
        await Promise.all(deletePromises);
      } catch (error) {
        console.error('Error cleaning up incomplete events:', error);
      }
    };
    cleanupIncompleteEvents();

    setLoading(false);

    return () => {
      listeners.forEach(unsub => unsub());
    };
  }, [user, setVenues, setRecentEvents, setOwnedVenuesList, setSharedVenuesList, setOrgVenuesList, setOwnedEventsList, setSharedEventsList, setOrgEventsList]);

  // Combine the owned, shared and org lists (an event shared with the viewer brings its venue along).
  useEffect(() => {
    const venueMap = new Map<string, Venue>();
    [...ownedVenuesList, ...sharedVenuesList, ...orgVenuesList].forEach(v => {
      venueMap.set(v.id, v);
    });

    const rawEvents = [...ownedEventsList, ...sharedEventsList, ...orgEventsList];
    const processedEvents = rawEvents.map(event => {
      if (event.venue && !venueMap.has(event.venue.id)) {
        venueMap.set(event.venue.id, event.venue);
      }
      let dateStr: string;
      if (typeof event.date === 'string') {
        const d = new Date(event.date);
        dateStr = isNaN(d.getTime()) ? '' : d.toISOString();
      } else {
        dateStr = '';
      }
      return { ...event, date: dateStr } as Event;
    });

    // Remove duplicates (e.g. the viewer both owns an event and is in its sharedWith).
    const uniqueEvents = Array.from(new Map(processedEvents.map(item => [item.id, item])).values());

    setVenues(Array.from(venueMap.values()));
    setRecentEvents(uniqueEvents);
  }, [ownedVenuesList, sharedVenuesList, orgVenuesList, ownedEventsList, sharedEventsList, orgEventsList, setVenues, setRecentEvents]);

  const groupOf = (e: Event): EventGroup =>
    e.status === 'draft' ? 'drafts' : isEventScheduled(e) ? 'upcoming' : isEventEnded(e, nowTick) ? 'past' : 'live';

  const venueStats = useMemo(() => {
    const byVenue: Record<string, { count: number; lastUsed: number | null; live: Event | null; next: Event | null }> = {};
    for (const v of venues) byVenue[v.id] = { count: 0, lastUsed: null, live: null, next: null };

    for (const e of recentEvents) {
      const vId = e.venue?.id;
      if (!vId || !byVenue[vId]) continue;
      const stats = byVenue[vId];
      stats.count += 1;
      const ts = timeOf(e);
      const group = groupOf(e);
      if (group === 'live') stats.live = e;
      if (group === 'upcoming' && (!stats.next || ts < timeOf(stats.next))) stats.next = e;
      if (ts && group !== 'upcoming') stats.lastUsed = Math.max(stats.lastUsed ?? -Infinity, ts);
    }

    const sorted = [...venues].sort((a, b) => {
      const aLast = byVenue[a.id]?.lastUsed ?? -Infinity;
      const bLast = byVenue[b.id]?.lastUsed ?? -Infinity;
      return bLast - aLast;
    });

    return { byVenue, sorted };
    // groupOf reads nowTick
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venues, recentEvents, nowTick]);

  const accessOf = (v: Venue): Access[] => {
    const tags: Access[] = [];
    if (v.userId === user?.uid) tags.push('mine');
    if (user?.email && v.sharedWith?.includes(user.email)) tags.push('shared');
    if (v.isOrgVenue) tags.push('org');
    return tags;
  };

  const filteredVenues = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return venueStats.sorted.filter(
      (v) => (!q || (v.name || '').toLowerCase().includes(q)) && (access === 'all' || accessOf(v).includes(access)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venueStats.sorted, searchQuery, access, user]);

  const liveVenues = filteredVenues.filter((v) => venueStats.byVenue[v.id]?.live);
  const otherVenues = filteredVenues.filter((v) => !venueStats.byVenue[v.id]?.live);

  const selectedVenue = venues.find((v) => v.id === selectedVenueId);

  const q = query.trim().toLowerCase();
  const selectedVenueEvents = useMemo(() => {
    if (!selectedVenueId) return [];
    return recentEvents.filter(
      (e) => e.venue?.id === selectedVenueId && (tab !== 'events' || !q || (e.name || '').toLowerCase().includes(q)),
    );
  }, [selectedVenueId, recentEvents, q, tab]);

  const eventGroups = useMemo(() => {
    const map: Record<EventGroup, Event[]> = { live: [], upcoming: [], drafts: [], past: [] };
    for (const e of selectedVenueEvents) map[groupOf(e)].push(e);
    map.upcoming.sort((a, b) => timeOf(a) - timeOf(b));
    for (const k of ['live', 'drafts', 'past'] as const) map[k].sort((a, b) => timeOf(b) - timeOf(a));
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedVenueEvents, nowTick]);

  const venueLocations = useMemo(() => {
    if (!selectedVenue) return [];
    const named = !!selectedVenue.layers?.length;
    return venueLayers(selectedVenue).flatMap((l, layerIdx) =>
      (l.posts || []).map((p) => ({ post: p, layer: named ? l.name : '', layerIdx })),
    );
  }, [selectedVenue]);
  const shownLocations = venueLocations.filter(
    ({ post, layer }) => !q || postName(post).toLowerCase().includes(q) || layer.toLowerCase().includes(q),
  );
  const venueEquipment = selectedVenue?.equipment ?? [];
  const shownEquipment = venueEquipment.filter(
    (item) => !q || (item.name || '').toLowerCase().includes(q) || (item.location || '').toLowerCase().includes(q),
  );

  // Opens on the top venue on a wide screen (both panes show); a phone starts on the list.
  useEffect(() => {
    if (selectedVenueId || !filteredVenues.length) return;
    if (window.matchMedia('(min-width: 1024px)').matches) setSelectedVenueId(filteredVenues[0].id);
  }, [filteredVenues, selectedVenueId]);

  const selectVenue = (id: string) => {
    setSelectedVenueId(id);
    setTab('events');
    setQuery('');
    setPicked(null);
  };

  // A pick on the map scrolls its row into view.
  const pickKey = (p: MapPick | null) => (!p ? '' : p.kind === 'post' ? `post:${p.layer}:${p.name}` : `equipment:${p.name}`);
  const pickFromMap = (p: MapPick) => {
    setPicked(p);
    setTab(p.kind === 'post' ? 'locations' : 'equipment');
    requestAnimationFrame(() =>
      listRef.current?.querySelector(`[data-pick="${CSS.escape(pickKey(p))}"]`)?.scrollIntoView({ block: 'nearest' }),
    );
  };

  const formatRelativeDate = (timestamp: number | null) => {
    if (!timestamp) return 'Never used';
    const days = Math.floor((Date.now() - timestamp) / (1000 * 60 * 60 * 24));
    if (days === 0) return 'Used today';
    if (days === 1) return 'Used yesterday';
    if (days < 7) return `Used ${days} days ago`;
    if (days < 14) return `Used ${Math.floor(days / 7)} week ago`;
    if (days < 30) return `Used ${Math.floor(days / 7)} weeks ago`;
    return `Used ${new Date(timestamp).toLocaleDateString()}`;
  };

  // Authentication check
  useEffect(() => {
    if (ready && !user) {
      sessionStorage.setItem('redirectPath', '/venues/selection');
      router.push('/?login=true&error=auth');
    }
  }, [user, ready, router]);

  if (!ready || overviewOnly) {
    return <LoadingScreen label="Loading…" />;
  }

  if (!user) {
    return (
      <div className="bg-surface-deepest text-surface-light min-h-screen pt-24 px-6 flex items-center justify-center">
        <div>Redirecting...</div>
      </div>
    );
  }

  const venueMenu = (venue: Venue, label = 'Venue actions') => (
    <Dropdown placement="bottom-end" offset={6}>
      <DropdownTrigger>
        <button
          className="flex h-7 w-6 shrink-0 items-center justify-center bg-transparent text-surface-faint transition-colors hover:text-surface-light"
          aria-label={label}
          type="button"
        >
          <MoreVertical className="h-4 w-4" />
        </button>
      </DropdownTrigger>
      <DropdownMenu aria-label="Venue actions" disabledKeys={canManageVenue(venue) ? (isPhone ? ['edit'] : []) : ['edit', 'share', 'delete']}>
        <DropdownItem key="overview" startContent={<MapPin className="w-4 h-4" />} onPress={() => router.push(`/venues/overview?venueId=${venue.id}`)}>
          Overview
        </DropdownItem>
        <DropdownItem
          key="edit"
          startContent={<Edit className="w-4 h-4" />}
          description={!canManageVenue(venue) ? 'Only the owner or an admin can edit' : isPhone ? 'On a computer' : undefined}
          onPress={() => router.push(`/venues/management?venueId=${venue.id}`)}
        >
          Edit
        </DropdownItem>
        <DropdownItem
          key="share"
          startContent={<Share2 className="w-4 h-4" />}
          description={canManageVenue(venue) ? undefined : 'Only the owner or an admin can share'}
          onPress={() => setShareModalData({ id: venue.id, name: venue.name, type: 'venues', sharedWith: venue.sharedWith || [] })}
        >
          Share Venue
        </DropdownItem>
        <DropdownItem
          key="delete"
          className="text-danger"
          color="danger"
          startContent={<Trash2 className="w-4 h-4" />}
          description={canManageVenue(venue) ? undefined : 'Only the owner or an admin can delete'}
          onPress={() => handleDeleteVenue(venue.id)}
        >
          Delete
        </DropdownItem>
      </DropdownMenu>
    </Dropdown>
  );

  const eventMenu = (event: Event, destination: string, group: EventGroup) => (
    <Dropdown placement="bottom-end" offset={6}>
      <DropdownTrigger>
        <button
          className="flex h-7 w-6 items-center justify-center bg-transparent text-surface-faint transition-colors hover:text-surface-light"
          aria-label="Event actions"
          type="button"
        >
          <MoreVertical className="h-4 w-4" />
        </button>
      </DropdownTrigger>
      <DropdownMenu
        aria-label="Event actions"
        disabledKeys={[
          ...(canManageEvent(event) ? (event.legalHold ? ['delete'] : []) : ['share', 'delete']),
          ...(!event.isOrgEvent && !atOrgVenue(event) ? ['org'] : []),
        ]}
      >
        <DropdownItem key="resume" startContent={<Play className="w-4 h-4" />} onPress={() => router.push(destination)}>
          {group === 'upcoming' ? 'Launch or edit' : group === 'past' ? 'View Summary' : 'Resume Event'}
        </DropdownItem>
        <DropdownItem
          key="share"
          startContent={<Share2 className="w-4 h-4" />}
          description={canManageEvent(event) ? undefined : 'Only the owner or an admin can share'}
          onPress={() => setShareModalData({ id: event.id, name: event.name || 'Untitled', type: 'events', sharedWith: event.sharedWith || [] })}
        >
          Share Event
        </DropdownItem>
        {isAdmin ? (
          <DropdownItem
            key="org"
            startContent={<Building2 className="w-4 h-4" />}
            description={!event.isOrgEvent && !atOrgVenue(event) ? 'Make its venue an org venue in Settings first' : undefined}
            onPress={() => handleToggleOrgEvent(event)}
          >
            {event.isOrgEvent ? 'Remove from org events' : 'Designate as org event'}
          </DropdownItem>
        ) : null}
        <DropdownItem
          key="delete"
          className="text-danger"
          color="danger"
          startContent={<Trash2 className="w-4 h-4" />}
          description={!canManageEvent(event) ? 'Only the owner or an admin can delete' : event.legalHold ? 'On legal hold' : undefined}
          onPress={() => handleDeleteEvent(event.id)}
        >
          Delete
        </DropdownItem>
      </DropdownMenu>
    </Dropdown>
  );

  const venueRow = (venue: Venue) => {
    const stats = venueStats.byVenue[venue.id] ?? { count: 0, lastUsed: null, live: null, next: null };
    const isSelected = selectedVenueId === venue.id;
    const tags = accessOf(venue);
    const meta = stats.live
      ? `Live: ${stats.live.name || 'Untitled Event'}`
      : stats.next
        ? `Next ${formatEventDate(stats.next.date)} · ${stats.next.name || 'Untitled Event'}`
        : formatRelativeDate(stats.lastUsed);
    return (
      <div
        key={venue.id}
        className={`flex items-start gap-1 border-b border-l-2 border-b-surface-liner/60 pl-2.5 pr-1.5 transition-colors ${isSelected ? 'border-l-accent bg-accent/10' : 'border-l-transparent hover:bg-surface-deep/60'}`}
        data-testid={`venue-row-${venue.id}`}
      >
        <button
          type="button"
          onClick={() => selectVenue(venue.id)}
          aria-current={isSelected ? 'true' : undefined}
          className="min-w-0 flex-1 py-2 text-left"
        >
          <span className="flex items-baseline gap-2">
            <span role="heading" aria-level={3} className="min-w-0 truncate text-base font-semibold">{venue.name}</span>
            {venue.isOrgVenue && <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-accent">Org</span>}
            {!venue.isOrgVenue && tags.includes('shared') && !tags.includes('mine') && (
              <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-surface-faint">Shared</span>
            )}
            <span className="ml-auto shrink-0 font-mono text-xs text-surface-faint">{stats.count}</span>
          </span>
          <span className={`block truncate text-sm ${stats.live ? 'text-status-green' : 'text-surface-faint'}`}>{meta}</span>
        </button>
        <div className="pt-2">{venueMenu(venue)}</div>
      </div>
    );
  };

  const openLabel = (group: EventGroup) =>
    group === 'live' ? 'Dispatch' : group === 'upcoming' ? 'Set up' : group === 'drafts' ? 'Continue' : 'Summary';

  // Fixed column widths (table-fixed), so the tables keep their shape whatever is in them.
  const canStart = canStartEventAt(selectedVenue);
  // Adding an event here: the venue's owner, in a role that may start events.
  const mayCreate = canStart && can('createEvents') && !isPhone;

  const eventsTable = (
    <ScrollTable
      testId="venue-events-table"
      head={
        <tr>
          <th className={`${STICKY_HEAD} h-8 border-b border-surface-liner px-3 md:px-4`}>Event</th>
          <th className={`${STICKY_HEAD} hidden h-8 w-36 border-b border-surface-liner px-3 md:table-cell`}>Date</th>
          <th className={`${STICKY_HEAD} hidden h-8 w-20 border-b border-surface-liner px-3 md:table-cell`}>Teams</th>
          <th className={`${STICKY_HEAD} hidden h-8 w-20 border-b border-surface-liner px-3 xl:table-cell`}>Calls</th>
          <th className={`${STICKY_HEAD} hidden h-8 w-20 border-b border-surface-liner px-3 2xl:table-cell`}>Posts</th>
          <th className={`${STICKY_HEAD} h-8 w-32 border-b border-surface-liner px-3 md:px-4`}>
            <span className="sr-only">Open and actions</span>
          </th>
        </tr>
      }
    >
      {GROUPS.map(({ key, label, color }) => {
        const list = eventGroups[key];
        // Live and Upcoming carry the ways to add an event (start now, schedule), so they show even when empty.
        const action = !mayCreate || !selectedVenue || q
          ? null
          : key === 'live'
            ? { label: 'Start now', run: () => handleStartNewEvent(selectedVenue.id) }
            : key === 'upcoming'
              ? { label: 'Schedule', run: () => router.push(newEventCreatePath(selectedVenue.id, { schedule: true })) }
              : null;
        if (!list.length && !action) return null;
        return (
          <tbody key={key} data-testid={`venue-events-${key}`}>
            <tr>
              <th
                colSpan={eventColumns}
                scope="colgroup"
                className={`sticky top-0 z-10 border-b border-surface-liner bg-surface-deepest px-3 py-1 text-left text-xs font-semibold uppercase tracking-wider md:px-4 ${color}`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span>
                    {label} <span className="font-mono font-normal text-surface-faint">{list.length}</span>
                  </span>
                  {action && (
                    <span className="flex items-center gap-4">
                      {key === 'live' &&
                        withMember('venueActions').flatMap((x) =>
                          x.venueActions.map((a) => (
                            <button key={a.id} type="button" onClick={() => router.push(a.href(selectedVenue!.id))} className={ROW_ACTION} data-testid={`venue-action-${a.id}`}>
                              <WithPlus>{a.label}</WithPlus>
                            </button>
                          )),
                        )}
                      <button
                        type="button"
                        onClick={action.run}
                        disabled={isStartingEvent}
                        className={`${ROW_ACTION} disabled:opacity-60`}
                        data-testid={`venue-events-${key}-add`}
                      >
                        <WithPlus>{action.label}</WithPlus>
                      </button>
                    </span>
                  )}
                </div>
              </th>
            </tr>
            {list.map((event) => {
              const destination = eventPath(event, nowTick);
              const teams = event.staff?.length || 0;
              const calls = event.calls?.length || 0;
              return (
                <tr
                  key={event.id}
                  className="cursor-pointer transition-colors hover:bg-surface-deep/60 [&>td]:border-b [&>td]:border-surface-liner/60"
                  onClick={() => router.push(destination)}
                >
                  <td className="px-3 py-2 md:px-4">
                    <div className="flex min-w-0 items-baseline gap-2">
                      <span className="truncate font-semibold">{event.name || 'Untitled Event'}</span>
                      {isPracticeEvent(event) && <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-accent">Practice</span>}
                      {event.isOrgEvent && <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-accent">Org</span>}
                      {event.legalHold && (
                        <span role="img" aria-label="Legal hold" title="Legal hold" className="shrink-0 self-center text-status-blue">
                          <Lock className="h-3.5 w-3.5" aria-hidden />
                        </span>
                      )}
                    </div>
                    {/* Narrow screens: the hidden columns fold into one line. */}
                    <div className="truncate font-mono text-xs text-surface-faint md:hidden">
                      {formatEventDate(event.date)} · {teams} teams{calls ? ` · ${calls} calls` : ''}
                    </div>
                  </td>
                  <td className="hidden truncate whitespace-nowrap px-3 py-2 font-mono text-xs text-surface-light md:table-cell">{formatEventDate(event.date)}</td>
                  <td className="hidden px-3 py-2 font-mono md:table-cell">{teams}</td>
                  <td className="hidden px-3 py-2 font-mono xl:table-cell">{key === 'upcoming' ? '–' : calls}</td>
                  <td className="hidden px-3 py-2 font-mono 2xl:table-cell">{event.eventPosts?.length || 0}</td>
                  <td className="whitespace-nowrap px-3 py-1 text-right md:px-4" onClick={(e) => e.stopPropagation()}>
                    <span className="inline-flex items-center gap-2">
                      <button type="button" className={ROW_ACTION} onClick={() => router.push(destination)}>
                        {openLabel(key)}
                      </button>
                      {eventMenu(event, destination, key)}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        );
      })}
    </ScrollTable>
  );

  const rowPickClass = (key: string) =>
    `cursor-pointer transition-colors ${pickKey(picked) === key ? 'bg-accent/10' : 'hover:bg-surface-deep/60'}`;

  const locationsList = (
    <ScrollTable
      testId="venue-locations"
      head={
        <tr>
          <th className={`${STICKY_HEAD} h-8 border-b border-surface-liner px-3 md:px-4`}>Location</th>
          <th className={`${STICKY_HEAD} hidden h-8 w-36 border-b border-surface-liner px-3 sm:table-cell`}>Map layer</th>
          <th className={`${STICKY_HEAD} h-8 w-32 border-b border-surface-liner px-3 text-right md:px-4`}>Type</th>
        </tr>
      }
    >
      <tbody className="[&>tr>td]:border-b [&>tr>td]:border-surface-liner/60">
        {shownLocations.map(({ post, layer, layerIdx }, i) => {
          const standard = isStandardPost(post);
          const clinic = typeof post !== 'string' && post.isClinic;
          const pick: MapPick = { kind: 'post', layer: layerIdx, name: postName(post) };
          return (
            <tr key={`${postName(post)}-${i}`} data-pick={pickKey(pick)} className={rowPickClass(pickKey(pick))} onClick={() => setPicked(pick)}>
              <td className="truncate px-3 py-2 font-medium md:px-4">
                <button type="button" className="max-w-full truncate text-left" aria-pressed={pickKey(picked) === pickKey(pick)}>{postName(post)}</button>
              </td>
              <td className="hidden truncate px-3 py-2 text-surface-faint sm:table-cell">{layer || '–'}</td>
              <td className={`px-3 py-2 text-right text-xs font-semibold uppercase tracking-wider md:px-4 ${standard ? 'text-accent' : clinic ? 'text-status-green' : 'text-surface-faint'}`}>
                {standard ? 'Standard post' : clinic ? 'Clinic' : 'Location'}
              </td>
            </tr>
          );
        })}
      </tbody>
    </ScrollTable>
  );

  const equipmentList = (
    <ScrollTable
      testId="venue-equipment"
      head={
        <tr>
          <th className={`${STICKY_HEAD} h-8 border-b border-surface-liner px-3 md:px-4`}>Equipment</th>
          <th className={`${STICKY_HEAD} h-8 w-48 border-b border-surface-liner px-3 text-right md:px-4`}>Default location</th>
        </tr>
      }
    >
      <tbody className="[&>tr>td]:border-b [&>tr>td]:border-surface-liner/60">
        {shownEquipment.map((item) => {
          const pick: MapPick = { kind: 'equipment', name: item.name };
          return (
            <tr key={item.id} data-pick={pickKey(pick)} className={rowPickClass(pickKey(pick))} onClick={() => setPicked(pick)}>
              <td className="truncate px-3 py-2 font-medium md:px-4">
                <button type="button" className="max-w-full truncate text-left" aria-pressed={pickKey(picked) === pickKey(pick)}>{item.name}</button>
              </td>
              <td className="truncate px-3 py-2 text-right text-surface-faint md:px-4">{item.location || '–'}</td>
            </tr>
          );
        })}
      </tbody>
    </ScrollTable>
  );

  const emptyNote = (text: string) => <p className="px-4 py-6 text-sm text-surface-faint">{text}</p>;

  const tabs: { key: Tab; label: string; count: number }[] = selectedVenue
    ? [
        { key: 'events', label: 'Events', count: venueStats.byVenue[selectedVenue.id]?.count ?? 0 },
        { key: 'locations', label: 'Locations', count: venueLocations.length },
        { key: 'equipment', label: 'Equipment', count: venueEquipment.length },
      ]
    : [];


  return (
    // A fixed-height page: each pane scrolls on its own under its sticky headers, at every width.
    <main className="flex h-[calc(100dvh-3.5rem)] flex-col bg-surface-deepest px-4 pb-6 pt-8 text-surface-light md:px-8">
      <div className="mx-auto flex w-full max-w-[1600px] min-h-0 flex-1 flex-col">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <h1 className="text-3xl font-bold">Venues</h1>
        </div>
        {user && <ConfirmEmailNotice user={user} />}

        <div className="flex min-h-0 flex-1 border border-surface-liner">
          {/* Venues: the whole page on a narrow screen until one is picked. */}
          <section
            aria-label="Venue list"
            className={`${selectedVenueId ? 'hidden lg:flex' : 'flex'} w-full flex-col lg:w-72 lg:shrink-0 lg:border-r lg:border-surface-liner xl:w-80`}
          >
            <div className="flex flex-col gap-2 border-b border-surface-liner p-3">
              <Input
                placeholder="Search venues..."
                aria-label="Search venues"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                startContent={<Search className="w-4 h-4 text-surface-faint" />}
                variant="flat"
                size="sm"
                classNames={LIST_SEARCH_CLASSNAMES}
              />
              <div className="flex gap-3" role="group" aria-label="Show venues">
                {ACCESS.map(({ key, label }) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={access === key}
                    onClick={() => setAccess(key)}
                    className={`text-xs font-semibold uppercase tracking-wider transition-colors ${access === key ? 'text-surface-light underline decoration-accent decoration-2 underline-offset-4' : 'text-surface-faint hover:text-surface-light'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {loading && filteredVenues.length === 0 && (
                <div className="flex justify-center py-10" data-testid="venues-loading">
                  <span className="flex flex-col items-center gap-2 text-sm text-surface-faint"><CrowdcadLoader className="h-8 w-8 text-accent" />Loading venues…</span>
                </div>
              )}
              {!loading && filteredVenues.length === 0 && emptyNote(venues.length ? 'No venues match.' : isPhone ? 'No venues yet. Make one on a computer.' : 'No venues yet. Make one with New venue below.')}
              {liveVenues.length > 0 && (
                <div>
                  <div className={`${LIST_LABEL} border-b border-surface-liner px-3 py-1.5`}>Live now</div>
                  {liveVenues.map(venueRow)}
                </div>
              )}
              {otherVenues.length > 0 && (
                <div>
                  {liveVenues.length > 0 && <div className={`${LIST_LABEL} border-b border-surface-liner px-3 py-1.5`}>All venues</div>}
                  {otherVenues.map(venueRow)}
                </div>
              )}
              {/* The list's last row; it stays pinned to the bottom when the list is longer than the pane. */}
              {!isPhone && <button
                type="button"
                onClick={() => router.push('/venues/management')}
                className="sticky bottom-0 z-[2] flex w-full items-center gap-2 border-y border-surface-liner bg-surface-deepest px-3 py-2.5 text-left text-sm font-semibold uppercase tracking-wider text-surface-faint transition-colors hover:bg-surface-deep hover:text-accent"
                data-testid="venue-add-row"
              >
                <WithPlus>New venue</WithPlus>
              </button>}
            </div>
          </section>

          {/* The picked venue, or what is live and coming up across every venue the viewer can see. */}
          <section
            aria-label={selectedVenue ? selectedVenue.name : 'Venue details'}
            className={`${selectedVenueId ? 'flex' : 'hidden lg:flex'} min-w-0 flex-1 flex-col`}
          >
            {!selectedVenue ? (
              <div className="flex min-h-0 flex-1 items-center justify-center p-6 text-center text-sm text-surface-faint" data-testid="venue-detail-empty">
                {loading
                  ? 'Loading venues…'
                  : venues.length === 0
                    ? 'No venues yet. Make one with New venue, then start its first event here.'
                    : filteredVenues.length === 0
                      ? 'No venues match.'
                      : 'Pick a venue to see its events, locations and equipment.'}
              </div>
            ) : (
              <>
                <div className="border-b border-surface-liner px-3 py-3 md:px-4">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => setSelectedVenueId(null)}
                        className="mb-1 inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-surface-faint hover:text-surface-light lg:hidden"
                      >
                        <ChevronLeft className="h-4 w-4" />
                        Back
                      </button>
                      <div className="flex items-baseline gap-2">
                        <h2 className="truncate text-2xl font-bold">{selectedVenue.name}</h2>
                        {selectedVenue.isOrgVenue && <span className="shrink-0 text-xs font-semibold uppercase tracking-wider text-accent">Org</span>}
                      </div>
                    </div>
                    <div className="-mr-1 shrink-0">{venueMenu(selectedVenue, 'More venue actions')}</div>
                  </div>
                  {!canStart && can('createEvents') && (
                    <p className="mt-1 text-right text-xs text-surface-faint">Only this venue&apos;s owner can start a new event here.</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-1 border-b border-surface-liner px-1 md:px-2">
                  <div className="flex items-center gap-x-1" role="tablist" aria-label="Venue details">
                  {tabs.map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      role="tab"
                      aria-selected={tab === t.key}
                      onClick={() => {
                        setTab(t.key);
                        setQuery('');
                        setPicked(null);
                      }}
                      className={`-mb-px h-10 border-b-2 px-2 text-sm font-semibold uppercase tracking-wider transition-colors md:px-3 ${tab === t.key ? 'border-accent text-surface-light' : 'border-transparent text-surface-faint hover:text-surface-light'}`}
                      data-testid={`venue-tab-${t.key}`}
                    >
                      {t.label} <span className="font-mono font-normal text-surface-faint">{t.count}</span>
                    </button>
                  ))}
                  </div>
                  {(
                    <Input
                      key={tab}
                      placeholder={`Filter ${tab}`}
                      aria-label={`Filter ${tab}`}
                      value={query}
                      onValueChange={setQuery}
                      size="sm"
                      variant="flat"
                      className="my-1.5 ml-auto w-full sm:w-56"
                      classNames={LIST_SEARCH_CLASSNAMES}
                    />
                  )}
                </div>

                {tab === 'events' ? (
                  <div className="flex min-h-0 flex-1 flex-col" role="tabpanel">
                    {selectedVenueEvents.length === 0 && (q || !mayCreate)
                      ? emptyNote(q ? 'No events match.' : isPhone ? 'No events yet. Set events up on a computer.' : 'No events yet.')
                      : eventsTable}
                  </div>
                ) : (
                  // Locations and equipment: the list, with the venue's map beside it (above it on a narrow screen).
                  <div className="flex min-h-0 flex-1 flex-col xl:flex-row" role="tabpanel">
                    <div ref={listRef} className="order-2 flex min-h-0 flex-1 flex-col xl:order-1 xl:w-[26rem] xl:flex-none xl:border-r xl:border-surface-liner">
                      {tab === 'locations' &&
                        (venueLocations.length === 0
                          ? emptyNote('No locations yet. Add them with Edit.')
                          : shownLocations.length === 0
                            ? emptyNote('No locations match.')
                            : locationsList)}
                      {tab === 'equipment' &&
                        (venueEquipment.length === 0
                          ? emptyNote('No equipment yet. Add it with Edit.')
                          : shownEquipment.length === 0
                            ? emptyNote('No equipment matches.')
                            : equipmentList)}
                    </div>
                    <div className="order-1 h-56 flex-none border-b border-surface-liner sm:h-72 xl:order-2 xl:h-auto xl:min-w-0 xl:flex-1 xl:border-b-0">
                      <VenuePreviewMap venue={selectedVenue} picked={picked} onPick={pickFromMap} />
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </div>

      {shareModalData && (
        <ShareModal
          isOpen={!!shareModalData}
          onClose={() => setShareModalData(null)}
          resourceId={shareModalData.id}
          resourceName={shareModalData.name}
          collectionName={shareModalData.type}
          currentSharedWith={
            shareModalData.type === 'venues'
              ? venues.find(v => v.id === shareModalData.id)?.sharedWith || []
              : recentEvents.find(e => e.id === shareModalData.id)?.sharedWith || []
          }
          onUpdate={() => {}}
        />
      )}
      {confirmDialog}
    </main>
  );
}
