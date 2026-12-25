'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { firstOf } from '@/extensions';
import { authService, SecondFactorRequiredError, SecondFactorSetupRequiredError } from '@/lib/services';
import { authErrorMessage } from '@/lib/authMessages';
import { setAuthCookie } from '@/lib/authCookie';
import {
  ModalHeader,
  ModalBody,
  ModalFooter,
  Button,
  Input,
} from '@heroui/react';
import { LABELED_FIELD_CLASSNAMES } from '@/components/ui/fieldClassNames';
import { SecondFactorSetupFlow } from '@/components/auth/secondfactor';
import AppDialog from '@/components/ui/overlay/AppDialog';

interface LoginModalProps {
  open: boolean;
  mode: 'login' | 'signup';
  onClose: () => void;
  setMode: (mode: 'login' | 'signup') => void;
  initialError?: string | null;
}

export default function LoginModal({
  open,
  mode,
  onClose,
  setMode,
  initialError,
}: LoginModalProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  // Two-step sign-in: the prompt from SecondFactorRequiredError, then the code.
  const [codePrompt, setCodePrompt] = useState<string | null>(null);
  const [code, setCode] = useState('');
  /** Why an authenticator app has to be set up before this account can sign in. */
  const [setupPrompt, setSetupPrompt] = useState<string | null>(null);
  /** False when the server sends no email, so "Forgot password?" says who to ask. */
  const [canEmail, setCanEmail] = useState(true);

  // Reset state when modal opens/closes
  useEffect(() => {
    if (open && initialError) {
      setError(initialError);
    } else if (!open) {
      setError(null);
      setEmail('');
      setPassword('');
      setConfirmPassword('');
      setShowForgotPassword(false);
      setResetMessage(null);
      setCodePrompt(null);
      setCode('');
      setSetupPrompt(null);
    }
  }, [open, initialError]);

  // Reset fields when switching modes
  useEffect(() => {
    setError(null);
    setPassword('');
    setConfirmPassword('');
    setShowForgotPassword(false);
    setResetMessage(null);
    setCodePrompt(null);
    setCode('');
    setSetupPrompt(null);
  }, [mode]);

  useEffect(() => {
    if (showForgotPassword) authService.canEmailPasswordReset().then(setCanEmail, () => setCanEmail(true));
  }, [showForgotPassword]);

  const enter = () => {
    setAuthCookie(true);

    router.refresh();
    onClose();

    const redirectPath = sessionStorage.getItem('redirectPath');
    const confined = mode === 'login' ? firstOf((x) => x.auth?.confinedTo?.(firstOf((y) => y.auth?.signInEmail?.(email)) ?? email)) : null;
    if (confined) {
      router.push(confined.home);
    } else if (redirectPath) {
      sessionStorage.removeItem('redirectPath');
      router.push(redirectPath);
    } else {
      router.push('/venues/selection');
    }
  };

  const handleSubmit = async () => {
    if (submitting) return;
    setError(null);

    if (mode === 'signup' && password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    try {
      setSubmitting(true);

      if (codePrompt) {
        await authService.completeSecondFactor(code);
      } else if (mode === 'login') {
        // An extension may map what was typed to an account (a field login's username), and sign it in itself.
        const account = firstOf((x) => x.auth?.signInEmail?.(email)) ?? email;
        const ownSignIn = firstOf((x) => x.auth?.signIn?.(account, password) ?? null);
        if (ownSignIn) await ownSignIn;
        else await authService.signIn(account, password);
      } else {
        await authService.signUp(email, password);
      }

      enter();
    } catch (err: unknown) {
      if (err instanceof SecondFactorRequiredError) setCodePrompt(err.message);
      else if (err instanceof SecondFactorSetupRequiredError) setSetupPrompt(err.message);
      else if (codePrompt) setError(authErrorMessage(err));
      else if (err instanceof Error) setError(err.message);
      else setError('Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendResetEmail = async () => {
    if (!email || resetSubmitting) return;
    setResetSubmitting(true);
    setResetMessage(null);
    try {
      await authService.sendPasswordResetEmail(email, `${window.location.origin}/reset-password`);
    } catch {
      // Deliberately swallowed — always show the same generic message below
      // so this form can't be used to enumerate which emails have accounts.
    } finally {
      setResetSubmitting(false);
      setResetMessage('If an account exists for that email, a reset link has been sent.');
    }
  };

  const isSubmitDisabled = codePrompt
    ? submitting || !code.trim()
    : submitting ||
      !email ||
      !password ||
      (mode === 'signup' && !confirmPassword);

  const inputClassNames = LABELED_FIELD_CLASSNAMES;

  return (
    <AppDialog isOpen={open} onClose={onClose} isDismissable={!setupPrompt}>
        {(close) => (
          <>
            <ModalHeader className="text-2xl font-bold text-surface">
              {showForgotPassword ? 'Reset Password' : codePrompt || setupPrompt ? 'Two-step sign-in' : mode === 'login' ? 'Login' : 'Create an Account'}
            </ModalHeader>

            {setupPrompt ? (
              <ModalBody className="gap-4 pb-5">
                <p className="text-sm text-surface-light/80">{setupPrompt}</p>
                <SecondFactorSetupFlow method="app" confirmed onDone={enter} onCancel={onClose} />
              </ModalBody>
            ) : codePrompt ? (
              <ModalBody>
                <p className="text-sm text-surface-light/80">{codePrompt}</p>
                <Input
                  label="Code"
                  labelPlacement="inside"
                  variant="flat"
                  color="default"
                  size="lg"
                  radius="lg"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  classNames={inputClassNames}
                  value={code}
                  onValueChange={setCode}
                  aria-label="Code"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSubmit();
                  }}
                />
                {error && <p className="text-sm text-status-red">{error}</p>}
              </ModalBody>
            ) : showForgotPassword ? (
              <ModalBody>
                <p className="text-sm text-surface-light/80">
                  {canEmail
                    ? "Enter your account email and we'll send you a link to reset your password."
                    : "This server doesn't send email. Ask one of your administrators for a password reset link (Settings > People)."}
                </p>
                {canEmail && <Input
                  label="Email Address"
                  labelPlacement="inside"
                  variant="flat"
                  color="default"
                  size="lg"
                  radius="lg"
                  type="email"
                  classNames={inputClassNames}
                  value={email}
                  onValueChange={setEmail}
                  aria-label="Email Address"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSendResetEmail();
                  }}
                />}

                {resetMessage && (
                  <p className="text-sm text-surface-light">{resetMessage}</p>
                )}

                <p className="mt-1 text-sm text-surface-light">
                  <button
                    type="button"
                    onClick={() => {
                      setShowForgotPassword(false);
                      setResetMessage(null);
                    }}
                    className="text-status-blue hover:underline"
                  >
                    Back to login
                  </button>
                </p>
              </ModalBody>
            ) : (
              <ModalBody>
                <Input
                  label="Email Address"
                  description={mode === 'login' ? firstOf((x) => x.auth?.signInHint) ?? undefined : undefined}
                  labelPlacement="inside"
                  variant="flat"
                  color="default"
                  size="lg"
                  radius="lg"
                  type={mode === 'login' ? 'text' : 'email'}
                  autoComplete={mode === 'login' ? 'username' : 'email'}
                  autoCapitalize="none"
                  classNames={inputClassNames}
                  value={email}
                  onValueChange={setEmail}
                  aria-label="Email Address"
                />

                <Input
                  label="Password"
                  labelPlacement="inside"
                  variant="flat"
                  color="default"
                  size="lg"
                  radius="lg"
                  type="password"
                  description={mode === 'signup' ? '12 characters or more. A few unrelated words work well.' : undefined}
                  classNames={inputClassNames}
                  value={password}
                  onValueChange={setPassword}
                  aria-label="Password"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && mode === 'login') handleSubmit();
                  }}
                />

                {mode === 'signup' && (
                  <Input
                    label="Confirm Password"
                    labelPlacement="inside"
                    variant="flat"
                    color="default"
                    size="lg"
                    radius="lg"
                    type="password"
                    classNames={inputClassNames}
                    value={confirmPassword}
                    onValueChange={setConfirmPassword}
                    aria-label="Confirm Password"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSubmit();
                    }}
                  />
                )}

                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => setShowForgotPassword(true)}
                    className="self-start text-sm text-status-blue hover:underline"
                  >
                    Forgot password?
                  </button>
                )}

                {error && (
                  <p className="text-sm text-status-red">{error}</p>
                )}

                <p className="mt-1 text-sm text-surface-light">
                  {mode === 'login' ? (
                    <>
                      Don&apos;t have an account?{' '}
                      <button
                        type="button"
                        onClick={() => setMode('signup')}
                        className="text-status-blue hover:underline"
                      >
                        Sign Up
                      </button>
                    </>
                  ) : (
                    <>
                      Already have an account?{' '}
                      <button
                        type="button"
                        onClick={() => setMode('login')}
                        className="text-status-blue hover:underline"
                      >
                        Log in
                      </button>
                    </>
                  )}
                </p>
              </ModalBody>
            )}

            {!setupPrompt && <ModalFooter className="flex justify-end gap-2">
              <Button
                onPress={() => {
                  close();
                  onClose();
                }}
                className="px-4 py-2 hover:bg-status-red/10 border border-status-red text-status-red"
                variant="bordered"
                radius="lg"
              >
                Cancel
              </Button>
              {showForgotPassword && !canEmail ? null : showForgotPassword ? (
                <Button
                  onPress={handleSendResetEmail}
                  radius="lg"
                  className="px-4 py-2 bg-accent hover:bg-accent/90 text-accent-foreground"
                  isDisabled={!email || resetSubmitting}
                  isLoading={resetSubmitting}
                >
                  Send Reset Link
                </Button>
              ) : (
              <Button
                onPress={handleSubmit}
                radius="lg"
                className="px-4 py-2 bg-accent hover:bg-accent/90 text-accent-foreground"
                isDisabled={isSubmitDisabled}
                isLoading={submitting}
              >
                {codePrompt ? 'Verify' : mode === 'login' ? 'Login' : 'Sign Up'}
              </Button>
              )}
            </ModalFooter>}
          </>
        )}
    </AppDialog>
  );
}
