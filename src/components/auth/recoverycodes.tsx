'use client';
/** The recovery codes, shown once: after setting up an authenticator app, or after asking for new ones. */
import { useState } from 'react';
import { Button } from '@heroui/react';
import { TextAction } from '@/components/settings/blocks';
import { downloadTextFile } from '@/lib/downloadFile';

export default function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(codes.join('\n'));
      setCopied(true);
    } catch {
      // No clipboard on a plain-HTTP address: the codes can still be selected or downloaded.
    }
  };

  const download = () =>
    downloadTextFile(
      'crowdcad-recovery-codes.txt',
      `CrowdCAD recovery codes\r\nEach one works once, in place of a code from your authenticator app.\r\n\r\n${codes.join('\r\n')}\r\n`,
      'text/plain',
    );

  return (
    <div className="flex flex-col gap-4" data-testid="recovery-codes">
      <div className="space-y-1">
        <p className="font-medium">Save your recovery codes</p>
        <p className="text-sm text-surface-light/80">
          If you lose your phone, sign in with one of these instead. Each works once. Keep them somewhere other than your phone: they won&apos;t be shown again.
        </p>
      </div>
      <ul className="grid grid-cols-2 gap-x-6 gap-y-1 border border-surface-liner p-3 font-mono text-surface-light">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-5">
        <Button onPress={onDone} className="bg-accent text-accent-foreground">
          I&apos;ve saved them
        </Button>
        <TextAction onClick={() => void copy()}>{copied ? 'Copied' : 'Copy'}</TextAction>
        <TextAction onClick={download}>Download</TextAction>
      </div>
    </div>
  );
}
