'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Card, CardBody, Button } from '@heroui/react';
import { useLinkToken } from '@/hooks/useLinkToken';
import { authService } from '@/lib/services';

/** Where the link that confirms an address opens on PocketBase (Firebase has its own page). */
export default function VerifyEmailPage() {
  const token = useLinkToken();
  const [state, setState] = useState<'ready' | 'busy' | 'done' | 'failed'>('ready');
  useEffect(() => {
    if (token === null) setState('failed');
  }, [token]);

  // On a click, not on opening: mail filters open links to check them, and each works once.
  const confirm = async () => {
    if (!token) return;
    setState('busy');
    try {
      await authService.confirmEmail(token);
      setState('done');
    } catch {
      setState('failed');
    }
  };

  const text = {
    ready: ['Confirm Your Email', 'This shows that the address is yours, so you can open what others share with it.'],
    busy: ['Confirm Your Email', 'One moment…'],
    done: ['Email Confirmed', 'You can now open the events and venues shared with you.'],
    failed: ['Invalid Link', 'This link is invalid, was already used or has expired. Sign in and send yourself a new one from your profile.'],
  }[state];

  return (
    <main className="relative min-h-[calc(100vh-3.5rem)] overflow-hidden bg-surface-deepest text-surface-light">
      <section className="relative z-10 mx-auto max-w-md px-6 py-12">
        {token !== undefined && (
          <Card isBlurred className="border border-default-200" style={{ backgroundColor: 'hsl(var(--surface-bg-2) / 0.5)' }}>
            <CardBody className="p-6">
              <h1 className="mb-2 text-2xl font-semibold">{text[0]}</h1>
              <p className="text-surface-light/80" role="status">{text[1]}</p>
              {state === 'ready' || state === 'busy' ? (
                <Button size="lg" radius="lg" className="mt-6 self-start bg-accent text-accent-foreground hover:bg-accent/90" isLoading={state === 'busy'} onPress={() => void confirm()}>
                  Confirm
                </Button>
              ) : (
                <Link href="/" className="mt-4 inline-block text-status-blue hover:underline">
                  Go to CrowdCAD
                </Link>
              )}
            </CardBody>
          </Card>
        )}
      </section>
    </main>
  );
}
