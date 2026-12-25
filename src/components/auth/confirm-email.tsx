'use client';
/**
 * Confirming the signed-in account's own address (src/lib/emailTrust.ts): a notice where shared events and venues are
 * listed, while they stay closed, and a row in the profile.
 */
import { useEffect, useState } from 'react';
import { SettingRow, TextAction } from '@/components/settings/blocks';
import { authErrorMessage } from '@/lib/authMessages';
import { emailTrust, type EmailTrust } from '@/lib/emailTrust';
import { authService, dbService, type ServiceUser } from '@/lib/services';
import type { UserDoc } from '@/lib/userDoc';

function useOwnEmail(user: ServiceUser) {
  const [trust, setTrust] = useState<EmailTrust | null>(null);
  /** Admins open everything, so nothing waits on their address. */
  const [isAdmin, setIsAdmin] = useState(false);
  const [canSend, setCanSend] = useState(false);
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    if (user.emailVerified) setTrust('confirmed');
    else {
      dbService.getDocument<UserDoc & Record<string, unknown>>('users', user.uid).then(
        // The record can say more than the database rules believe, so the account's own address and token decide.
        (snap) => {
          if (!live) return;
          setIsAdmin(snap.data?.isAdmin === true);
          setTrust(emailTrust(snap.exists && snap.data ? { ...snap.data, emailVerified: false, verified: false } : null, user.email ?? ''));
        },
        // Not known (offline): say nothing.
        () => undefined,
      );
      authService.canEmailPasswordReset().then((can) => live && setCanSend(can), () => undefined);
    }
    return () => {
      live = false;
    };
  }, [user.uid, user.email, user.emailVerified]);

  const send = async () => {
    setMessage(null);
    try {
      await authService.sendEmailVerification();
      setSent(true);
    } catch (err) {
      setMessage(authErrorMessage(err));
    }
  };
  const check = async () => {
    setMessage(null);
    try {
      // Everything on the page was read without the shared part.
      if (await authService.refreshEmailVerified()) window.location.reload();
      else setMessage('Not confirmed yet. Open the link in the email first.');
    } catch (err) {
      setMessage(authErrorMessage(err));
    }
  };
  const actions = canSend && (
    <span className="flex flex-wrap gap-x-5 gap-y-1">
      {sent && <TextAction onClick={() => void check()}>I opened the link</TextAction>}
      <TextAction onClick={() => void send()}>{sent ? 'Send again' : 'Send the link'}</TextAction>
    </span>
  );
  return { trust, isAdmin, canSend, sent, message, actions };
}

/** Shown while others' shared events and venues are closed to this account. */
export function ConfirmEmailNotice({ user }: { user: ServiceUser }) {
  const { trust, isAdmin, canSend, sent, message, actions } = useOwnEmail(user);
  if (trust !== 'waiting' || isAdmin) return null;
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border border-surface-liner px-4 py-3" role="status" data-testid="confirm-email-notice">
      <p className="text-sm text-surface-light/80">
        {sent
          ? `A link is on its way to ${user.email}.`
          : canSend
            ? `Confirm ${user.email} to open events and venues shared with you.`
            : `Events and venues shared with ${user.email} open once an administrator approves your address (Settings > People).`}
        {message && <span className="block text-status-red">{message}</span>}
      </p>
      {actions}
    </div>
  );
}

export function EmailRow({ user }: { user: ServiceUser }) {
  const { trust, isAdmin, canSend, sent, message, actions } = useOwnEmail(user);
  if (!trust) return null;
  const hint = {
    confirmed: 'Confirmed',
    approved: 'Approved by an administrator',
    before: canSend ? 'Not confirmed yet' : 'Not confirmed. This server sends no email, so nothing is needed from you.',
    waiting: canSend ? 'Not confirmed. Events and venues shared with you stay closed until it is.' : 'Waiting for an administrator to approve it (Settings > People)',
  }[trust];
  return (
    <SettingRow
      label="Email address"
      testId="email-row"
      hint={
        <>
          {sent ? `A link is on its way to ${user.email}.` : isAdmin && trust === 'waiting' ? 'Not confirmed. Admins open everything, so nothing waits on it.' : hint}
          {message && <span className="block text-status-red">{message}</span>}
        </>
      }
    >
      {trust === 'confirmed' ? null : actions}
    </SettingRow>
  );
}
