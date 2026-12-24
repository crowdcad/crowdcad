'use client';
/**
 * Covers a signed-in page after a stretch without input and asks for the
 * password again (timing in src/lib/idleLock.ts). Off until an admin
 * turns it on and sets the minutes (Profile > Admin > Security); a browser
 * marked as a display board never locks. Live data keeps updating
 * underneath, so nothing is missed while it's locked. Unlocking is recorded
 * in the audit log; "Sign out" ends the session instead.
 *
 * The password needs the server. With no connection the lock takes this browser's offline PIN
 * (src/lib/offline/offlinePin.ts); if none is set it doesn't start until the connection is back, since nobody could
 * open the board again, and says so. A browser already locked stays locked.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, Input } from '@heroui/react';
import { Lock } from '@/components/ui/icons';
import { auditLog, authService, SecondFactorRequiredError } from '@/lib/services';
import { FIELD_CLASSNAMES } from '@/components/ui/fieldClassNames';
import { LAST_ACTIVITY_KEY, LOCKED_KEY, readNumber, shouldLock, writeValue } from '@/lib/idleLock';
import { isDisplayBoard } from '@/lib/securitySettings';
import { useSecuritySettings } from '@/hooks/useSecuritySettings';
import { authErrorMessage } from '@/lib/authMessages';
import { isConnectionError } from '@/lib/offline/connection';
import { allowPinAgain, checkPin, hasPin } from '@/lib/offline/offlinePin';
import { serverReachable } from '@/lib/offline/serverReachable';
import { useOnline } from '@/hooks/useOnline';
import { setLockPaused } from '@/hooks/useLockPaused';
import { TextAction } from '@/components/settings/blocks';

const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

export default function IdleLock({ enabled }: { enabled: boolean }) {
  const { settings } = useSecuritySettings();
  const minutes = settings.idleLockMinutes;
  const [displayBoard, setDisplayBoard] = useState(false);
  const active = enabled && minutes > 0 && !displayBoard;
  const [locked, setLocked] = useState(false);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [codePrompt, setCodePrompt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** The server can't check a password right now. */
  const [offline, setOffline] = useState(false);
  /** The lock was due, but nobody could have unlocked it. */
  const [heldOpen, setHeldOpen] = useState(false);
  const online = useOnline();
  const checking = useRef(false);
  const lastWrite = useRef(0);

  // localStorage isn't readable during server rendering.
  useEffect(() => setDisplayBoard(isDisplayBoard()), []);

  const lock = useCallback(() => {
    writeValue(LOCKED_KEY, '1');
    setHeldOpen(false);
    setLocked(true);
  }, []);

  useEffect(() => {
    if (!active) {
      // Turned off (or this browser became a display board) while locked.
      setLocked(false);
      setHeldOpen(false);
      return;
    }
    let stopped = false;
    const due = () => shouldLock(readNumber(LAST_ACTIVITY_KEY), Date.now(), minutes);
    const check = async () => {
      if (readNumber(LOCKED_KEY) === 1) return lock();
      if (!due()) return setHeldOpen(false);
      if (hasPin(authService.currentUser?.uid)) return lock();
      if (checking.current) return;
      checking.current = true;
      try {
        const reachable = await serverReachable();
        if (stopped) return;
        // Due when it was asked, so input while asking doesn't call it off.
        if (reachable) lock();
        else setHeldOpen(true);
      } finally {
        checking.current = false;
      }
    };
    // Locked in another tab, or idle past the limit since this browser was last used.
    if (readNumber(LOCKED_KEY) === 1 || due()) void check();
    else writeValue(LAST_ACTIVITY_KEY, String(Date.now()));

    const onActivity = () => {
      if (readNumber(LOCKED_KEY) === 1 || checking.current) return;
      const now = Date.now();
      if (now - lastWrite.current > 5_000) {
        lastWrite.current = now;
        writeValue(LAST_ACTIVITY_KEY, String(now));
      }
    };
    ACTIVITY_EVENTS.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    const timer = window.setInterval(() => void check(), 10_000);
    const onVisible = () => void check();
    document.addEventListener('visibilitychange', onVisible);
    // Held open for want of a connection: lock as soon as it's back.
    window.addEventListener('online', onVisible);
    return () => {
      stopped = true;
      ACTIVITY_EVENTS.forEach((e) => window.removeEventListener(e, onActivity));
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
    };
  }, [active, minutes, lock]);

  // Which to ask for: the PIN while the server can't be reached, else the password.
  useEffect(() => {
    if (!locked) return;
    let stopped = false;
    void serverReachable().then((reachable) => {
      if (!stopped) setOffline(!reachable);
    });
    return () => {
      stopped = true;
    };
  }, [locked, online]);

  const uid = authService.currentUser?.uid;
  const pinMode = offline && !codePrompt && hasPin(uid);

  const finishUnlock = () => {
    writeValue(LOCKED_KEY, null);
    writeValue(LAST_ACTIVITY_KEY, String(Date.now()));
    void auditLog.record({ action: 'auth.unlock', ...(pinMode ? { detail: 'offline PIN' } : {}) });
    setPassword('');
    setCode('');
    setCodePrompt(null);
    setLocked(false);
  };

  const unlock = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (pinMode && uid) {
        // The PIN is only for when a password can't be checked.
        if (await serverReachable()) {
          setOffline(false);
          setPassword('');
          setError('The connection is back. Enter your password.');
          return;
        }
        const result = await checkPin(uid, password);
        if (result === 'ok') return finishUnlock();
        setPassword('');
        setError(result === 'wrong' ? 'That PIN is not right.' : 'Too many wrong PINs. Enter your password once the connection is back.');
        return;
      }
      if (codePrompt) await authService.completeSecondFactor(code);
      else await authService.reauthenticate(password);
      if (uid) allowPinAgain(uid);
      finishUnlock();
    } catch (err) {
      if (err instanceof SecondFactorRequiredError) setCodePrompt(err.message);
      else if (isConnectionError(err)) {
        setOffline(true);
        setPassword('');
        setError(hasPin(uid) ? "Can't reach the server. Use your offline PIN." : "Can't reach the server to check the password. Try again once the connection is back.");
      }
      else setError(authErrorMessage(err, 'That password is not right.'));
    } finally {
      setBusy(false);
    }
  };

  // The board's status says so (src/components/dispatch/boardstatus.tsx).
  const paused = active && !locked && (heldOpen || (!online && !hasPin(uid)));
  useEffect(() => {
    setLockPaused(paused);
    return () => setLockPaused(false);
  }, [paused]);

  const signOut = async () => {
    writeValue(LOCKED_KEY, null);
    await authService.signOut();
    window.location.assign('/');
  };

  if (!active || !locked) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="idle-lock-title"
      data-testid="idle-lock"
      className="fixed inset-0 z-[9998] flex items-center justify-center bg-surface-deepest/95 p-4 backdrop-blur-md"
    >
      <form onSubmit={unlock} className="flex w-full max-w-sm flex-col gap-4 border border-surface-liner bg-surface-deep p-6">
        <div className="flex items-center gap-3">
          <Lock className="h-5 w-5 text-accent" aria-hidden="true" />
          <h2 id="idle-lock-title" className="text-xl font-bold">
            Locked
          </h2>
        </div>
        {codePrompt ? (
          <>
            <p className="text-sm text-surface-light/80">{codePrompt}</p>
            <Input
              label="Code"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              value={code}
              onChange={(ev) => setCode(ev.target.value)}
              classNames={FIELD_CLASSNAMES}
            />
          </>
        ) : (
          <>
            <p className="text-sm text-surface-light/80">
              {pinMode
                ? `No activity for ${minutes} minutes, and no connection. Enter the offline PIN set on this browser.`
                : `No activity for ${minutes} minutes. Enter the password for ${authService.currentUser?.email ?? 'this account'} to continue.`}
            </p>
            {offline && !pinMode && (
              <p className="text-sm text-status-orange">
                No connection, so the password can&apos;t be checked yet. This screen unlocks once it&apos;s back. Unsent changes are kept.
              </p>
            )}
            <Input
              key={pinMode ? 'pin' : 'password'}
              type="password"
              label={pinMode ? 'Offline PIN' : 'Password'}
              inputMode={pinMode ? 'numeric' : undefined}
              autoComplete={pinMode ? 'off' : 'current-password'}
              autoFocus
              value={password}
              onChange={(ev) => setPassword(ev.target.value)}
              classNames={FIELD_CLASSNAMES}
            />
          </>
        )}
        {error && (
          <p className="text-sm text-status-red" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" isLoading={busy} isDisabled={codePrompt ? !code.trim() : !password} className="bg-accent text-accent-foreground">
          Unlock
        </Button>
        {pinMode && (
          <TextAction
            onClick={() => {
              setOffline(false);
              setPassword('');
              setError(null);
            }}
          >
            Use password
          </TextAction>
        )}
        <Button type="button" variant="light" onPress={signOut}>
          Sign out instead
        </Button>
      </form>
    </div>
  );
}
