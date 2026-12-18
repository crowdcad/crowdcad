'use client';
import { useEffect, useSyncExternalStore } from 'react';
import { useRole } from './useAdmin';
import { useAuth } from './useauth';
import { parseRolePermissions, roleCan, subscribeRolePermissions, type Permission, type Role, type RolePermissions } from '@/lib/roles';

// One subscription to the role permissions record for the whole tab, like useAdmin's.
let permissions: RolePermissions = parseRolePermissions(null);
let loaded = false;
let unsubscribe: (() => void) | null = null;
/** The account the subscription was started for: a read before sign-in is refused, so it starts again after. */
let startedFor: string | null | undefined;
const listeners = new Set<() => void>();

function start(uid: string | null) {
  if (unsubscribe && startedFor === uid) return;
  unsubscribe?.();
  startedFor = uid;
  if (loaded) {
    loaded = false;
    listeners.forEach((l) => l());
  }
  unsubscribe = subscribeRolePermissions((next) => {
    permissions = next;
    loaded = true;
    listeners.forEach((l) => l());
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The role permissions record (Settings > Roles), live. */
export function useRolePermissions(): { permissions: RolePermissions; loading: boolean } {
  const current = useSyncExternalStore(subscribe, () => permissions, () => permissions);
  const isLoaded = useSyncExternalStore(subscribe, () => loaded, () => false);
  const { user, ready } = useAuth();
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (ready) start(uid);
  }, [ready, uid]);
  return { permissions: current, loading: !isLoaded };
}

/**
 * What the signed-in account may do. The app hides what it can't; the database rules decide
 * what it really can (viewing and starting events, the roster). `loading` is true until both
 * the role and the permissions have answered.
 */
export function usePermissions(): { role: Role; loading: boolean; can: (permission: Permission) => boolean } {
  const { role, loading: roleLoading } = useRole();
  const { permissions: current, loading } = useRolePermissions();
  return {
    role,
    loading: roleLoading || (role !== 'admin' && loading),
    can: (permission) => roleCan(role, current, permission),
  };
}
