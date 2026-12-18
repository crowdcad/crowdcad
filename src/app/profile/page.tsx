'use client';

import { useAuth } from '@/hooks/useauth';
import LoadingScreen from '@/components/ui/loading-screen';
import SectionedPage, { PageSection } from '@/components/layout/sectionedpage';
import ProfileInfoSection from '@/components/profile/profile-info-section';
import SecuritySection from '@/components/profile/security-section';
import PreferencesSection from '@/components/profile/preferences-section';

const SECTIONS = [
  { id: 'profile', label: 'Profile' },
  { id: 'security', label: 'Security' },
  { id: 'preferences', label: 'Preferences' },
];

/** Profile: your own account and preferences. The organization's setup is in Settings (admins). */
export default function ProfilePage() {
  const { user, ready } = useAuth();

  if (!ready) return <LoadingScreen label="Loading…" />;
  if (!user) return <div className="p-8">You are not signed in.</div>;

  return (
    <SectionedPage title="Profile" sections={SECTIONS} testId="profile-page">
      <PageSection id="profile">
        <ProfileInfoSection user={user} />
      </PageSection>
      <PageSection id="security">
        <SecuritySection user={user} />
      </PageSection>
      <PageSection id="preferences">
        <PreferencesSection />
      </PageSection>
    </SectionedPage>
  );
}
