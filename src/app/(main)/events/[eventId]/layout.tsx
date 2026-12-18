'use client';

import type { ReactNode } from 'react';
import { useParams } from 'next/navigation';
import RoleGate from '@/components/auth/rolegate';
import { NEW_EVENT_ID } from '@/lib/newEvent';

/** Every event page needs "View events"; setting up a new one needs "Start new events". */
export default function EventLayout({ children }: { children: ReactNode }) {
  const { eventId } = useParams<{ eventId: string }>();
  return <RoleGate permission={eventId === NEW_EVENT_ID ? 'createEvents' : 'viewEvents'}>{children}</RoleGate>;
}
