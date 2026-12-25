'use client';
/**
 * For a member who can't sign in, on a server that may send no email (PocketBase): an admin makes a password reset
 * link to hand over, or removes a lost phone's authenticator app. Either needs the admin's own password, since
 * together they'd open the member's account. The server records both in the audit log.
 */
import { useState, type FormEvent } from 'react';
import { Button, Input, ModalBody, ModalFooter, ModalHeader } from '@heroui/react';
import AppDialog from '@/components/ui/overlay/AppDialog';
import { Segmented, TextAction } from '@/components/settings/blocks';
import { FIELD_CLASSNAMES } from '@/components/ui/fieldClassNames';
import { authErrorMessage } from '@/lib/authMessages';
import { authService } from '@/lib/services';

type Problem = 'password' | 'phone';

export default function MemberSignInHelp({ member, onClose }: { member: { id: string; email: string }; onClose: () => void }) {
  const [problem, setProblem] = useState<Problem>('password');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<{ url: string; minutes: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const [wasReset, setWasReset] = useState(false);
  const done = !!link || wasReset;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const help = authService.memberHelp;
    if (!help || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (problem === 'password') {
        const { token, minutes } = await help.passwordResetToken(member.id, password);
        setLink({ url: `${window.location.origin}/reset-password#token=${encodeURIComponent(token)}`, minutes });
      } else {
        await help.resetSecondFactor(member.id, password);
        setWasReset(true);
      }
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setPassword('');
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
    } catch {
      // No clipboard on a plain-HTTP address: the link can still be selected.
    }
  };

  return (
    <AppDialog isOpen onClose={onClose} isDismissable={!done} testId="member-sign-in-help">
      <form onSubmit={submit}>
        <ModalHeader>Help {member.email} sign in</ModalHeader>
        <ModalBody className="gap-4 py-4">
          {link ? (
            <>
              <p className="text-sm text-surface-light/80">
                Give this link only to {member.email}, in person or by a message you trust. It works once, for {link.minutes} minutes, and lets whoever opens it set the password.
              </p>
              <p className="select-all break-all border border-surface-liner p-3 font-mono text-xs" data-testid="reset-link">
                {link.url}
              </p>
              <TextAction className="self-start" onClick={() => void copy()}>
                {copied ? 'Copied' : 'Copy link'}
              </TextAction>
            </>
          ) : wasReset ? (
            <p className="text-sm text-surface-light/80">
              The authenticator app was removed and {member.email} is signed out everywhere. If two-step sign-in is required, they set up a new app the next time they sign in.
            </p>
          ) : (
            <>
              <Segmented<Problem>
                label="What they need"
                value={problem}
                onChange={(v) => {
                  setProblem(v);
                  setError(null);
                }}
                options={[
                  { value: 'password', label: 'Forgot password' },
                  { value: 'phone', label: 'Lost phone' },
                ]}
              />
              <p className="text-sm text-surface-light/80">
                {problem === 'password'
                  ? 'Makes a link for choosing a new password. If they use two-step sign-in, they still need their code.'
                  : "Removes their authenticator app and signs them out everywhere. Check it's really them first. A recovery code also works, if they saved theirs."}
              </p>
              <Input
                type="password"
                label="Your password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                classNames={FIELD_CLASSNAMES}
              />
              {error && (
                <p className="text-sm text-status-red" role="alert">
                  {error}
                </p>
              )}
            </>
          )}
        </ModalBody>
        <ModalFooter>
          {done ? (
            <Button onPress={onClose} className="bg-accent text-accent-foreground">
              Done
            </Button>
          ) : (
            <>
              <Button variant="light" onPress={onClose}>
                Cancel
              </Button>
              <Button type="submit" isLoading={busy} isDisabled={!password} className="bg-accent text-accent-foreground">
                {problem === 'password' ? 'Make a link' : 'Remove their app'}
              </Button>
            </>
          )}
        </ModalFooter>
      </form>
    </AppDialog>
  );
}
