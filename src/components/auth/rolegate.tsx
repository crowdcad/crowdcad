'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { useAuth } from '@/hooks/useauth';
import { usePermissions } from '@/hooks/usePermissions';
import { ROLE_LABELS, type Permission } from '@/lib/roles';
import LoadingScreen from '@/components/ui/loading-screen';

/**
 * Shows its children only to a role that may do this (Settings > Roles). Signed-out visitors pass
 * through: the page underneath already sends them to sign in. The database rules back this up.
 */
export default function RoleGate({ permission, children }: { permission: Permission; children: ReactNode }) {
  const { user, ready } = useAuth();
  const { role, loading, can } = usePermissions();
  if (!ready || (user && loading)) return <LoadingScreen label="Loading…" />;
  if (!user || can(permission)) return <>{children}</>;
  return (
    <main className="mx-auto max-w-xl px-6 py-16 text-surface-light" data-testid="role-gate">
      <h1 className="text-2xl font-semibold">Not available for your role</h1>
      <p className="mt-2 text-surface-light/70">
        You&apos;re signed in as a {ROLE_LABELS[role].toLowerCase()}. An admin can change what your role can do in Settings.
      </p>
      <Link href="/" className="mt-6 inline-flex h-10 items-center bg-accent px-4 font-semibold text-accent-foreground hover:bg-accent/90">
        Back to home
      </Link>
    </main>
  );
}
