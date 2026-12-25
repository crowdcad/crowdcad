'use client';
/**
 * Settings > Email, on PocketBase: the mail server that password resets and address checks go out through
 * (pb_hooks/email.pb.js). Saved only once the mail server has taken a test message. Firebase sends its own.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { Button, Input, Select, SelectItem } from '@heroui/react';
import { SettingRow, SettingsBlock, TextAction } from '@/components/settings/blocks';
import { FIELD_CLASSNAMES } from '@/components/ui/fieldClassNames';
import { authErrorMessage } from '@/lib/authMessages';
import { MAIL_PROVIDERS, onlyLocal, providerOf, type MailProviderId } from '@/lib/mailProviders';
import { authService, type EmailSettings, type ServiceUser } from '@/lib/services';

const EMPTY = { host: '', port: '587', username: '', smtpPassword: '', senderName: 'CrowdCAD', senderAddress: '' };

export default function AdminEmailSection({ currentUser }: { currentUser: ServiceUser }) {
  const setup = authService.emailSetup;
  const [settings, setSettings] = useState<EmailSettings | null | undefined>(undefined);
  const [editing, setEditing] = useState<'on' | 'off' | null>(null);
  const [provider, setProvider] = useState<MailProviderId>('gmail');
  const [form, setForm] = useState(EMPTY);
  const [adminPassword, setAdminPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setup?.get().then(setSettings, (err) => {
      setSettings(null);
      setError(authErrorMessage(err));
    });
  }, [setup]);

  if (!setup || settings === undefined) return null;

  const chosen = MAIL_PROVIDERS[provider];
  const appUrl = window.location.origin;
  const set = (name: keyof typeof EMPTY) => (value: string) => setForm((f) => ({ ...f, [name]: value }));

  const open = (what: 'on' | 'off') => {
    setError(null);
    setMessage(null);
    setAdminPassword('');
    if (what === 'on' && settings?.host) {
      setProvider(settings.enabled ? providerOf(settings.host) : 'gmail');
      if (settings.enabled) setForm({ ...EMPTY, host: settings.host, port: String(settings.port), username: settings.username, senderName: settings.senderName, senderAddress: settings.senderAddress });
    }
    setEditing(what);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (editing === 'off') {
        setSettings(await setup.turnOff(adminPassword));
        setMessage('Email is off.');
      } else {
        const senderAddress = form.senderAddress.trim();
        setSettings(
          await setup.save(
            {
              host: chosen.host ?? form.host.trim(),
              port: chosen.host ? 587 : Number(form.port),
              username: chosen.username === 'sender' ? senderAddress : (chosen.username ?? form.username.trim()),
              // Google shows app passwords in groups of four.
              smtpPassword: provider === 'gmail' ? form.smtpPassword.replace(/\s/g, '') : form.smtpPassword,
              senderName: form.senderName.trim(),
              senderAddress,
              appUrl,
            },
            adminPassword,
          ),
        );
        setMessage(`Email is on. A test message went to ${currentUser.email}.`);
      }
      setEditing(null);
      setForm(EMPTY);
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setAdminPassword('');
      setBusy(false);
    }
  };

  const field = (name: keyof typeof EMPTY, label: string, props: Partial<React.ComponentProps<typeof Input>> = {}) => (
    <Input label={label} value={form[name]} onValueChange={set(name)} classNames={FIELD_CLASSNAMES} autoComplete="off" {...props} />
  );

  return (
    <SettingsBlock
      title="Outgoing email"
      description="For password reset links and confirming new people's addresses. Optional: without it, admins do both in Settings > People."
      testId="admin-email-section"
      action={
        !editing && settings ? (
          <>
            {settings.enabled && (
              <TextAction danger onClick={() => open('off')}>
                Turn off
              </TextAction>
            )}
            <TextAction onClick={() => open('on')}>{settings.enabled ? 'Change' : 'Turn on'}</TextAction>
          </>
        ) : undefined
      }
    >
      {settings === null ? (
        !error && <p className="mt-2 text-sm text-surface-faint">This PocketBase server needs the pb_hooks folder of this version first (docs/SETUP_POCKETBASE.md).</p>
      ) : (
        <SettingRow
          label={settings.enabled ? 'On' : 'Off'}
          hint={settings.enabled ? `From ${settings.senderAddress} through ${settings.host}. Links open ${settings.appUrl}.` : "This server doesn't send email."}
        />
      )}
      {message && (
        <p className="mt-2 text-sm text-surface-light/80" role="status">
          {message}
        </p>
      )}

      {editing && (
        <form onSubmit={submit} className="space-y-4 border-b border-surface-liner/60 py-4" data-testid="email-form">
          {editing === 'on' && (
            <>
              <Select
                label="Mail service"
                selectedKeys={new Set([provider])}
                disallowEmptySelection
                onSelectionChange={(keys) => {
                  setProvider(Array.from(keys as Set<string>)[0] as MailProviderId);
                  setForm((f) => ({ ...f, smtpPassword: '' }));
                }}
                classNames={{ trigger: FIELD_CLASSNAMES.inputWrapper }}
                className="max-w-md"
              >
                {(Object.keys(MAIL_PROVIDERS) as MailProviderId[]).map((id) => (
                  <SelectItem key={id}>{MAIL_PROVIDERS[id].label}</SelectItem>
                ))}
              </Select>
              <ol className="list-decimal space-y-1 pl-5 text-sm text-surface-light/80">
                {chosen.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {!chosen.host && field('host', 'Mail server', { placeholder: 'smtp.example.org', isRequired: true })}
                {!chosen.host && field('port', 'Port', { inputMode: 'numeric', isRequired: true })}
                {field('senderAddress', chosen.username === 'sender' ? 'Gmail address' : 'Sender address', { type: 'email', isRequired: true })}
                {field('senderName', 'Sender name')}
                {!chosen.username && field('username', chosen.usernameLabel ?? 'Username')}
                {field('smtpPassword', chosen.secret, {
                  type: 'password',
                  autoComplete: 'new-password',
                  description: settings?.enabled && settings.hasPassword ? 'Leave empty to keep the saved one.' : undefined,
                })}
              </div>
              {onlyLocal(window.location.hostname) && (
                <p className="text-sm text-status-orange" data-testid="local-links">
                  Links in these emails will open {appUrl}, which works only {/^(localhost|127\.)/.test(window.location.hostname) ? 'on this computer' : 'on this network'}. Do this from the address your people use.
                </p>
              )}
            </>
          )}
          {editing === 'off' && (
            <p className="text-sm text-surface-light/80">Reset links and new addresses then need an admin again. The saved password is removed.</p>
          )}
          <Input
            type="password"
            label="Your CrowdCAD password"
            autoComplete="current-password"
            value={adminPassword}
            onValueChange={setAdminPassword}
            isRequired
            classNames={FIELD_CLASSNAMES}
            className="max-w-md"
          />
          {error && (
            <p className="text-sm text-status-red" role="alert">
              {error}
            </p>
          )}
          <div className="flex gap-3">
            <Button type="submit" isLoading={busy} className="bg-accent text-accent-foreground">
              {editing === 'off' ? 'Turn off' : 'Send test and save'}
            </Button>
            <Button variant="light" isDisabled={busy} onPress={() => setEditing(null)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
      {error && !editing && <p className="mt-2 text-sm text-status-red">{error}</p>}
    </SettingsBlock>
  );
}
