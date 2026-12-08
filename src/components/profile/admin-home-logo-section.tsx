'use client';
/** Profile > Admin > Home page logo: the organization's logo beside CrowdCAD's on the home page (src/lib/homeLogo.ts). */
import { useEffect, useRef, useState } from 'react';
import { Button, Card, CardBody } from '@heroui/react';
import { saveHomeLogo, shrinkLogo, subscribeHomeLogo } from '@/lib/homeLogo';

export default function AdminHomeLogoSection() {
  const [logo, setLogo] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => subscribeHomeLogo(setLogo), []);
  if (logo === undefined) return null;

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card isBlurred className="w-full border border-default-200 bg-surface-deep/40" data-testid="admin-home-logo-section">
      <CardBody className="space-y-4 p-6">
        <div>
          <h3 className="text-xl font-semibold">Home page logo</h3>
          <p className="mt-1 text-sm text-surface-light/70">Your organization&apos;s logo, shown beside CrowdCAD&apos;s on the home page to everyone, signed in or not.</p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex h-24 w-24 items-center justify-center border border-surface-liner bg-surface-deepest">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- a data URL, nothing for next/image to optimize
              <img src={logo} alt="Home page logo" className="max-h-full max-w-full object-contain p-2" data-testid="admin-home-logo-preview" />
            ) : (
              <span className="text-xs text-surface-faint">None</span>
            )}
          </div>
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void run(async () => saveHomeLogo(await shrinkLogo(file)));
            }}
            data-testid="admin-home-logo-file"
          />
          <Button size="sm" radius="lg" className="bg-accent text-accent-foreground" isLoading={busy} onPress={() => input.current?.click()} data-testid="admin-home-logo-upload">
            {logo ? 'Replace' : 'Upload'}
          </Button>
          {logo && (
            <Button size="sm" radius="lg" variant="flat" isDisabled={busy} onPress={() => void run(() => saveHomeLogo(null))} data-testid="admin-home-logo-remove">
              Remove
            </Button>
          )}
        </div>
        {error && <p className="text-sm text-status-red">{error}</p>}
      </CardBody>
    </Card>
  );
}
