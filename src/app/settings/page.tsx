'use client';

import type { ComponentType } from 'react';
import Link from 'next/link';
import { useAuth } from '@/hooks/useauth';
import { useAdmin } from '@/hooks/useAdmin';
import LoadingScreen from '@/components/ui/loading-screen';
import SectionedPage, { PageSection } from '@/components/layout/sectionedpage';
import AdminCertificationsSection from '@/components/profile/admin-certifications-section';
import AdminVenuesSection from '@/components/profile/admin-venues-section';
import AdminUsersSection from '@/components/profile/admin-users-section';
import AdminSecuritySection from '@/components/profile/admin-security-section';
import AdminEmailSection from '@/components/profile/admin-email-section';
import AdminRecordsSection from '@/components/profile/admin-records-section';
import AdminAllRecordsSection from '@/components/profile/admin-all-records-section';
import AdminAuditSection from '@/components/profile/admin-audit-section';
import RolePermissionsSection from '@/components/settings/role-permissions-section';
import { authService } from '@/lib/services';
import { extensions, type SettingsGroup } from '@/extensions';

const GROUPS: { id: SettingsGroup; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'roles', label: 'Roles' },
  { id: 'people', label: 'People' },
  { id: 'dispatch', label: 'Dispatch' },
  { id: 'venues', label: 'Venues' },
  { id: 'security', label: 'Security' },
  { id: 'email', label: 'Email' },
  { id: 'records', label: 'Records' },
  { id: 'integrations', label: 'Integrations' },
];

/** Extension packs' sections by group; the older adminSections go under Integrations. */
function packSections(): Record<SettingsGroup, ComponentType<{ uid: string }>[]> {
  const out = Object.fromEntries(GROUPS.map((g) => [g.id, [] as ComponentType<{ uid: string }>[]])) as Record<SettingsGroup, ComponentType<{ uid: string }>[]>;
  for (const x of extensions) {
    for (const { group, Section } of x.settingsSections ?? []) out[group].push(Section);
    out.integrations.push(...(x.adminSections ?? []));
  }
  return out;
}

/** Settings: the organization's setup, for admins only. Each person's own account is in Profile. */
export default function SettingsPage() {
  const { user, ready } = useAuth();
  const { isAdmin, loading } = useAdmin();

  if (!ready || (user && loading)) return <LoadingScreen label="Loading…" />;
  if (!user) return <div className="p-8">You are not signed in.</div>;
  if (!isAdmin) {
    return (
      <main className="mx-auto max-w-xl px-6 py-16 text-surface-light" data-testid="settings-admins-only">
        <h1 className="text-2xl font-semibold">Settings are for admins</h1>
        <p className="mt-2 text-surface-light/70">Your own account and preferences are in your profile.</p>
        <Link href="/profile" className="mt-6 inline-flex h-10 items-center bg-accent px-4 font-semibold text-accent-foreground hover:bg-accent/90">
          Go to Profile
        </Link>
      </main>
    );
  }

  const packs = packSections();
  const core: Partial<Record<SettingsGroup, React.ReactNode>> = {
    roles: <RolePermissionsSection />,
    people: <AdminUsersSection currentUser={user} />,
    dispatch: <AdminCertificationsSection />,
    venues: <AdminVenuesSection currentUser={user} />,
    security: <AdminSecuritySection />,
    // Firebase sends its own email, with nothing to set up.
    email: authService.emailSetup && <AdminEmailSection currentUser={user} />,
    records: (
      <>
        <AdminRecordsSection />
        <AdminAllRecordsSection />
        <AdminAuditSection />
      </>
    ),
  };
  // A group shows when it has something in it (General and Integrations hold only packs' sections today).
  const groups = GROUPS.filter((g) => core[g.id] || packs[g.id].length > 0);

  return (
    <SectionedPage title="Settings" sections={groups} testId="settings-page">
      {groups.map((g) => (
        <PageSection key={g.id} id={g.id} title={g.label}>
          {core[g.id]}
          {packs[g.id].map((Section, i) => (
            <Section key={i} uid={user.uid} />
          ))}
        </PageSection>
      ))}
    </SectionedPage>
  );
}
