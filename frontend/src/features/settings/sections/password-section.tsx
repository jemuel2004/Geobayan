'use client';

import { KeyRound, LogOut, ShieldCheck, ShieldOff } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog } from '@/components/ui/dialog';
import { Alert, LoadingBlock } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import { api, errorMessage, setToken, useApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate } from '@/lib/format';
import type { TwoFactorStatus, User } from '@/lib/types';
import { NewPasswordForm } from '../new-password-form';
import { RecoveryCodes, TwoFactorSetup } from '../two-factor-setup';

export function PasswordSection() {
  const { notify } = useToast();
  const [confirm, setConfirm] = useState(false);

  return (
    <div className="max-w-2xl space-y-5">
      <Card>
        <CardHeader title="Change password" subtitle="Use one you don't use anywhere else. Your other devices are signed out." />
        <CardBody>
          <NewPasswordForm onDone={() => notify('Password changed. Your other devices were signed out.')} />
        </CardBody>
      </Card>

      <TwoFactorCard />

      <Card>
        <CardHeader title="Signed-in devices" subtitle="Lost a phone, or signed in on a shared computer?" />
        <CardBody className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-md text-sm text-stone-600">Sign out of GeoBayan everywhere except on this device. You stay signed in here.</p>
          <Button variant="secondary" icon={<LogOut className="size-4" />} onClick={() => setConfirm(true)}>
            Sign out other devices
          </Button>
        </CardBody>
      </Card>

      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Sign out other devices?"
        confirmLabel="Sign them out"
        message={<p>Every other browser and phone signed in to your account is signed out right away.</p>}
        onConfirm={async () => {
          try {
            const r = await api<{ token: string }>('/auth/sign-out-others', { method: 'POST' });
            setToken(r.token);
            notify('Your other devices were signed out');
          } catch (err) {
            notify(errorMessage(err), 'error');
          }
        }}
      />
    </div>
  );
}

/** Two-step sign-in: a code from an authenticator app after the password (OTP). */
function TwoFactorCard() {
  const { user, updateUser } = useAuth();
  const { notify } = useToast();
  const { data, error, mutate } = useApi<{ data: TwoFactorStatus }>('/auth/two-factor');
  const [settingUp, setSettingUp] = useState(false);
  const [ask, setAsk] = useState<'codes' | 'off' | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const status = data?.data;

  return (
    <Card>
      <CardHeader
        title="Two-step sign-in"
        subtitle="A 6-digit code from your phone after your password, so a stolen password alone can't get in"
        actions={status ? status.enabled ? <Badge tone="success">On</Badge> : <Badge tone={status.required ? 'warning' : 'neutral'}>{status.required ? 'Required' : 'Off'}</Badge> : null}
      />
      <CardBody className="space-y-4">
        {error ? (
          <Alert tone="danger">{error.message}</Alert>
        ) : !status ? (
          <LoadingBlock />
        ) : settingUp ? (
          <TwoFactorSetup
            onEnabled={() => void mutate()}
            onCancel={() => setSettingUp(false)}
            onDone={() => {
              setSettingUp(false);
              void mutate();
              notify('Two-step sign-in is on');
            }}
          />
        ) : status.enabled ? (
          <>
            <dl className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-sand-50 px-3.5 py-2.5 ring-1 ring-inset ring-sand-200">
                <dt className="text-xs text-stone-500">Turned on</dt>
                <dd className="text-sm font-semibold text-ink">{status.enabledAt ? formatDate(status.enabledAt) : 'Yes'}</dd>
              </div>
              <div className="rounded-xl bg-sand-50 px-3.5 py-2.5 ring-1 ring-inset ring-sand-200">
                <dt className="text-xs text-stone-500">Recovery codes left</dt>
                <dd className={status.recoveryCodesLeft <= 3 ? 'text-sm font-semibold text-coral-700' : 'text-sm font-semibold text-ink'}>
                  {status.recoveryCodesLeft} of 10{status.recoveryCodesLeft <= 3 ? ': make new ones' : ''}
                </dd>
              </div>
            </dl>
            {codes ? <RecoveryCodes codes={codes} email={user?.email ?? ''} /> : null}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-md text-xs text-stone-500">
                {status.required
                  ? 'Your administrator requires two-step sign-in for your account, so it stays on. New phone? Ask an administrator to reset it, then set it up again.'
                  : 'New phone? Turn it off and on again to move it to the new phone.'}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" icon={<KeyRound className="size-3.5" />} onClick={() => setAsk('codes')}>
                  New recovery codes
                </Button>
                {status.required ? null : (
                  <Button size="sm" variant="secondary" icon={<ShieldOff className="size-3.5" />} onClick={() => setAsk('off')}>
                    Turn off
                  </Button>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-md text-sm text-stone-600">
              Works with Google Authenticator, Microsoft Authenticator and other authenticator apps. Takes about a minute.
              {status.required ? ' Your administrator requires it for your account.' : ''}
            </p>
            <Button icon={<ShieldCheck className="size-4" />} onClick={() => setSettingUp(true)}>
              Turn on
            </Button>
          </div>
        )}
      </CardBody>

      <PasswordPrompt
        open={ask === 'codes'}
        onClose={() => setAsk(null)}
        title="Make new recovery codes?"
        message="Your current recovery codes stop working. Enter your password to continue."
        confirmLabel="Make new codes"
        onConfirm={async (password) => {
          const r = await api<{ data: { recoveryCodes: string[] } }>('/auth/two-factor/recovery-codes', { method: 'POST', body: { password } });
          setCodes(r.data.recoveryCodes);
          void mutate();
          notify('New recovery codes made. Save them now.');
        }}
      />
      <PasswordPrompt
        open={ask === 'off'}
        onClose={() => setAsk(null)}
        danger
        title="Turn off two-step sign-in?"
        message="Your password alone will sign you in again, and your recovery codes stop working. Enter your password to continue."
        confirmLabel="Turn off"
        onConfirm={async (password) => {
          const r = await api<{ user: User }>('/auth/two-factor/disable', { method: 'POST', body: { password } });
          updateUser(r.user);
          setCodes(null);
          void mutate();
          notify('Two-step sign-in is off');
        }}
      />
    </Card>
  );
}

/** Asks for the password again before a change to two-step sign-in. */
function PasswordPrompt({
  open,
  onClose,
  title,
  message,
  confirmLabel,
  danger,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: (password: string) => Promise<void>;
}) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const close = () => {
    setPassword('');
    setError(null);
    onClose();
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onConfirm(password);
      close();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="tf-password-form" variant={danger ? 'danger' : 'primary'} loading={busy} disabled={!password}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <form id="tf-password-form" onSubmit={submit} className="space-y-3">
        <p className="text-sm text-stone-600">{message}</p>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <Field label="Password" htmlFor="tf-password">
          <Input id="tf-password" type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
      </form>
    </Dialog>
  );
}
