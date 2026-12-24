'use client';

import { usePathname } from 'next/navigation';
import AppNavbar from '@/components/layout/appnavbar';
import { extensions } from '@/extensions';
import PageTitle from '@/components/layout/pagetitle';
import SkipLink from '@/components/layout/skiplink';
import SecondFactorGate from '@/components/auth/secondfactorgate';
import { useAuth } from '@/hooks/useauth';

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLiteRoute = pathname?.startsWith('/lite');
  // An extension pack's pages that draw their own top bar (e.g. a field app).
  const isPackChrome = !!pathname && extensions.some((x) => x.ownsTopBar?.(pathname));
  // A training module (/training/<id>) has its own bar (TrainingPlayer); the catalog keeps the navbar.
  const isTrainingPlayer = !!pathname && /^\/training\/[^/]+/.test(pathname);
  // The home page signed out is just its sign-in panel, with the site links at its foot.
  const { user } = useAuth();
  const isSignedOutHome = pathname === '/' && !user;

  return (
    <>
      <SkipLink />
      <PageTitle />
      {!isLiteRoute && !isPackChrome && !isTrainingPlayer && !isSignedOutHome && <AppNavbar />}
      <div>{children}</div>
      {!isLiteRoute && !isPackChrome && <SecondFactorGate />}
    </>
  );
}