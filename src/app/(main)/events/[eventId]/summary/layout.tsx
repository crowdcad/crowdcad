'use client';

import type { ReactNode } from 'react';
import RoleGate from '@/components/auth/rolegate';

/** An event's summary is a past event's page: it needs "View past events" too. */
export default function SummaryLayout({ children }: { children: ReactNode }) {
  return <RoleGate permission="viewPastEvents">{children}</RoleGate>;
}
