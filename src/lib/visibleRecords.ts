import { dbService } from '@/lib/services';

/**
 * The venues or events a user can see, read once: their own, ones shared with their email, and the organization's
 * (the same three the venues tab subscribes to). Newest-first is left to the caller.
 */
export async function loadVisible<T extends { id: string }>(
  collection: 'venues' | 'events',
  user: { uid: string; email?: string | null },
): Promise<T[]> {
  const orgFlag = collection === 'venues' ? 'isOrgVenue' : 'isOrgEvent';
  const queries = [
    dbService.queryCollection<Omit<T, 'id'>>(collection, [{ field: 'userId', op: '==', value: user.uid }]),
    dbService.queryCollection<Omit<T, 'id'>>(collection, [{ field: orgFlag, op: '==', value: true }]),
    ...(user.email ? [dbService.queryCollection<Omit<T, 'id'>>(collection, [{ field: 'sharedWith', op: 'array-contains', value: user.email }])] : []),
  ];
  const results = await Promise.all(queries.map((q) => q.catch(() => [])));
  const byId = new Map<string, T>();
  for (const snaps of results) for (const s of snaps) if (s.exists && s.data) byId.set(s.id, { ...(s.data as Omit<T, 'id'>), id: s.id } as T);
  return [...byId.values()];
}
