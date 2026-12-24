'use client';
/**
 * Profile > Security > Offline PIN: unlocks this browser when the idle lock comes on with no connection
 * (src/lib/offline/offlinePin.ts). Shown while the organization uses the idle lock. Asks for the password first.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { Input } from '@heroui/react';
import { ConfirmIdentity } from '@/components/auth/secondfactor';
import { SettingRow, TextAction } from '@/components/settings/blocks';
import { FIELD_CLASSNAMES } from '@/components/ui/fieldClassNames';
import { useSecuritySettings } from '@/hooks/useSecuritySettings';
import { clearPin, hasPin, pinSupported, setPin, validPin } from '@/lib/offline/offlinePin';

export default function OfflinePinRow({ uid }: { uid: string }) {
  const { settings } = useSecuritySettings();
  const [isSet, setIsSet] = useState(false);
  const [step, setStep] = useState<'view' | 'confirm' | 'enter'>('view');
  const [pin, setPinText] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);

  // localStorage isn't readable during server rendering.
  useEffect(() => setIsSet(hasPin(uid)), [uid]);

  if (!settings.idleLockMinutes) return null;

  const done = () => {
    setStep('view');
    setPinText('');
    setAgain('');
    setError(null);
    setIsSet(hasPin(uid));
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!validPin(pin)) return setError('Use 6 to 12 digits.');
    if (pin !== again) return setError("The PINs don't match.");
    try {
      await setPin(uid, pin);
      done();
    } catch {
      setError("This browser couldn't keep the PIN. Its storage is full or blocked.");
    }
  };

  const supported = typeof window === 'undefined' || pinSupported();
  return (
    <>
      <SettingRow
        label="Offline PIN"
        hint={
          supported
            ? 'Unlocks this browser when the connection is down. Without one, the idle lock waits for the connection.'
            : 'Needs a secure (https) address. Without a PIN, the idle lock waits for the connection.'
        }
        testId="offline-pin-row"
      >
        {step === 'view' && supported && (
          <div className="flex gap-5">
            <TextAction onClick={() => setStep('confirm')}>{isSet ? 'Change' : 'Set up'}</TextAction>
            {isSet && (
              <TextAction
                danger
                onClick={() => {
                  clearPin(uid);
                  done();
                }}
              >
                Remove
              </TextAction>
            )}
          </div>
        )}
        {step !== 'view' && <TextAction className="!text-surface-faint" onClick={done}>Cancel</TextAction>}
      </SettingRow>
      {step === 'confirm' && (
        <div className="max-w-sm border-b border-surface-liner/60 py-4">
          <ConfirmIdentity onConfirmed={() => setStep('enter')} />
        </div>
      )}
      {step === 'enter' && (
        <form onSubmit={save} className="flex max-w-sm flex-col gap-3 border-b border-surface-liner/60 py-4">
          <Input type="password" inputMode="numeric" autoComplete="off" label="New PIN (6 to 12 digits)" autoFocus value={pin} onChange={(e) => setPinText(e.target.value)} classNames={FIELD_CLASSNAMES} />
          <Input type="password" inputMode="numeric" autoComplete="off" label="New PIN again" value={again} onChange={(e) => setAgain(e.target.value)} classNames={FIELD_CLASSNAMES} />
          {error && <p className="text-sm text-status-red" role="alert">{error}</p>}
          <div><TextAction type="submit">Save PIN</TextAction></div>
        </form>
      )}
    </>
  );
}
