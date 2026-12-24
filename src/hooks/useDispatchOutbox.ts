'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { v4 as uuidv4 } from 'uuid';
import type { PatchOp } from '@/lib/offline/eventPatch';
import {
  isOutboxKey,
  loadOutbox,
  loadRefused,
  nextCreatedAt,
  removeRefused,
  removeWaiting,
  storeRefused,
  storeWaiting,
  type DispatchOutboxItem,
  type RefusedChange,
} from '@/lib/offline/dispatchOutbox';

/**
 * The board's waiting and refused changes (src/lib/offline/dispatchOutbox.ts), shared with this event's other
 * tabs. `itemsRef` is current the moment a change is made, before React renders. A change this browser couldn't
 * store stays here, counts as `unsafe`, and is tried again on every sync.
 */
export function useDispatchOutbox(eventId: string | undefined, enabled: boolean, onOtherTab: (added: DispatchOutboxItem[]) => void) {
  const itemsRef = useRef<DispatchOutboxItem[]>([]);
  const refusedRef = useRef<RefusedChange[]>([]);
  const unstored = useRef(new Set<string>());
  const [items, setItems] = useState<DispatchOutboxItem[]>([]);
  const [refused, setRefused] = useState<RefusedChange[]>([]);
  const [unsafe, setUnsafe] = useState(0);
  const otherTab = useRef(onOtherTab);
  otherTab.current = onOtherTab;

  const show = useCallback(() => {
    setItems(itemsRef.current);
    setRefused(refusedRef.current);
    setUnsafe(unstored.current.size);
  }, []);

  /** Reads what's stored (other tabs add and send too), keeping what only this tab holds. */
  const sync = useCallback(() => {
    if (!eventId || !enabled) return;
    for (const i of itemsRef.current) if (unstored.current.has(i.id) && storeWaiting(eventId, i)) unstored.current.delete(i.id);
    for (const i of refusedRef.current) if (unstored.current.has(i.id) && storeRefused(eventId, i)) unstored.current.delete(i.id);
    const mine = <T extends DispatchOutboxItem>(list: T[]) => list.filter((i) => unstored.current.has(i.id));
    const known = new Set(itemsRef.current.map((i) => i.id));
    itemsRef.current = [...loadOutbox(eventId), ...mine(itemsRef.current)].sort((a, b) => a.createdAt - b.createdAt);
    refusedRef.current = [...loadRefused(eventId), ...mine(refusedRef.current)];
    show();
    return itemsRef.current.filter((i) => !known.has(i.id));
  }, [eventId, enabled, show]);

  useEffect(() => {
    itemsRef.current = [];
    refusedRef.current = [];
    unstored.current.clear();
    show();
    if (!eventId || !enabled) return;
    sync();
    const onStorage = (e: StorageEvent) => {
      if (!isOutboxKey(eventId, e.key)) return;
      const added = sync();
      if (added?.length) otherTab.current(added);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [eventId, enabled, sync, show]);

  const add = useCallback((ops: PatchOp[]) => {
    if (!eventId) return;
    const item = { id: uuidv4(), createdAt: nextCreatedAt(itemsRef.current), ops };
    if (!storeWaiting(eventId, item)) unstored.current.add(item.id);
    itemsRef.current = [...itemsRef.current, item];
    show();
  }, [eventId, show]);

  const remove = useCallback((id: string) => {
    if (!eventId) return;
    removeWaiting(eventId, id);
    unstored.current.delete(id);
    itemsRef.current = itemsRef.current.filter((i) => i.id !== id);
    show();
  }, [eventId, show]);

  /** Keeps a change (or the part of it) the server won't take, with why. */
  const refuse = useCallback((item: DispatchOutboxItem, reason: string, ops: PatchOp[] = item.ops) => {
    if (!eventId) return;
    const kept: RefusedChange = { id: uuidv4(), createdAt: item.createdAt, ops, reason, refusedAt: Date.now() };
    if (!storeRefused(eventId, kept)) unstored.current.add(kept.id);
    refusedRef.current = [...refusedRef.current, kept];
    show();
  }, [eventId, show]);

  const discardRefused = useCallback((id: string) => {
    if (!eventId) return;
    removeRefused(eventId, id);
    unstored.current.delete(id);
    refusedRef.current = refusedRef.current.filter((i) => i.id !== id);
    show();
  }, [eventId, show]);

  return useMemo(
    () => ({ itemsRef, items, refused, unsafe, sync, add, remove, refuse, discardRefused }),
    [items, refused, unsafe, sync, add, remove, refuse, discardRefused],
  );
}
