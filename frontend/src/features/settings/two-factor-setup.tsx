'use client';

import { Check, Copy, Download, ShieldCheck, Smartphone } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Alert, LoadingBlock } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/field';
import { api, errorMessage, setToken } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { TwoFactorSetupKey, User } from '@/lib/types';

/**
 * One request for a new key at a time: each request replaces the key kept aside on the server, so a second one (React
 * runs effects twice in development) would leave the QR code on screen out of date.
 */
let inflight: Promise<TwoFactorSetupKey> | null = null;
function requestSetupKey(): Promise<TwoFactorSetupKey> {
  inflight ??= api<{ data: TwoFactorSetupKey }>('/auth/two-factor/setup', { method: 'POST' })
    .then((r) => r.data)
    .finally(() => setTimeout(() => (inflight = null), 0));
  return inflight;
}

/**
 * Turning on two-step sign-in: scan the QR code with an authenticator app, type the code it shows, then keep the
 * recovery codes. Used in Settings > Password and on the screen shown when an administrator requires it.
 */
export function TwoFactorSetup({ onDone, onCancel, onEnabled }: { onDone: () => void; onCancel?: () => void; onEnabled?: () => void }) {
  const { user, updateUser } = useAuth();
  const [setup, setSetup] = useState<TwoFactorSetupKey | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Turned on: the account is kept back until the recovery codes were seen (the set-up screen would close at once).
  const [done, setDone] = useState<{ codes: string[]; user: User } | null>(null);

  useEffect(() => {
    let live = true;
    requestSetupKey()
      .then((key) => live && setSetup(key))
      .catch((err) => live && setLoadError(errorMessage(err)));
    return () => {
      live = false;
    };
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ data: { recoveryCodes: string[] }; token: string; user: User }>('/auth/two-factor/enable', { method: 'POST', body: { code } });
      // Other sign-ins (the password alone) just ended; this device carries on with its new token.
      setToken(r.token);
      setDone({ codes: r.data.recoveryCodes, user: r.user });
      onEnabled?.();
    } catch (err) {
      setError(errorMessage(err));
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="space-y-4">
        <Alert tone="info" title="Two-step sign-in is on">
          From now on GeoBayan asks for a code from your app after your password. Your other devices were signed out.
        </Alert>
        <RecoveryCodes codes={done.codes} email={user?.email ?? ''} />
        <div className="flex justify-end">
          <Button
            icon={<Check className="size-4" />}
            onClick={() => {
              updateUser(done.user);
              onDone();
            }}
          >
            I saved my recovery codes
          </Button>
        </div>
      </div>
    );
  }

  if (loadError) return <Alert tone="danger">{loadError}</Alert>;
  if (!setup) return <LoadingBlock />;

  const ready = /^\d{6}$/.test(code.replace(/\s/g, ''));
  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-start">
        {/* An <img> of the SVG: shown, never run. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(setup.qrSvg)}`}
          alt="QR code to add GeoBayan to your authenticator app"
          width={176}
          height={176}
          className="mx-auto size-44 rounded-xl bg-white p-1.5 ring-1 ring-stone-200 sm:mx-0"
        />
        <ol className="space-y-3 text-sm text-stone-600">
          <Step n={1}>
            Install an authenticator app on your phone if you don&apos;t have one: <b className="font-semibold text-ink">Google Authenticator</b>,{' '}
            <b className="font-semibold text-ink">Microsoft Authenticator</b> or any app that shows 6-digit codes.
          </Step>
          <Step n={2}>
            In the app, add an account and scan this QR code.
            {/* On a phone the app may be on this very screen: the link opens it with the key filled in. */}
            <a
              href={setup.uri}
              className="mt-2 hidden w-fit items-center gap-1.5 rounded-lg bg-brand-50 px-3 py-1.5 text-[13px] font-semibold text-brand-800 ring-1 ring-inset ring-brand-200 pointer-coarse:flex"
            >
              <Smartphone className="size-3.5" aria-hidden />
              Open in my authenticator app
            </a>
            <KeyText value={setup.key} />
          </Step>
          <Step n={3}>Type the 6-digit code the app now shows for GeoBayan.</Step>
        </ol>
      </div>

      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Field label="Code from the app" htmlFor="tf-code" className="w-full max-w-[220px]">
          <Input
            id="tf-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            placeholder="123456"
            value={code}
            onChange={(e) => {
              setCode(e.target.value.replace(/[^0-9 ]/g, ''));
              setError(null);
            }}
            className="tabular text-center text-lg font-semibold tracking-[0.3em]"
          />
        </Field>
        <div className="flex flex-wrap gap-2">
          {onCancel ? (
            <Button variant="secondary" onClick={onCancel} disabled={busy}>
              Cancel
            </Button>
          ) : null}
          <Button type="submit" loading={busy} disabled={!ready} icon={<ShieldCheck className="size-4" />}>
            Turn on
          </Button>
        </div>
      </div>
    </form>
  );
}

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden className="tabular flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-800 ring-1 ring-inset ring-brand-200">
        {n}
      </span>
      <span className="min-w-0 pt-0.5 leading-relaxed">{children}</span>
    </li>
  );
}

/** The key as text, for an app that cannot scan (or a phone that is the screen itself). */
function KeyText({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <details className="mt-2 rounded-xl bg-sand-50 px-3 py-2 ring-1 ring-inset ring-sand-200">
      <summary className="cursor-pointer text-[13px] font-semibold text-brand-700">Can&apos;t scan? Enter a key instead</summary>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <code className="min-w-0 break-all font-mono text-[13px] tracking-wide text-ink">{value}</code>
        <Button
          size="sm"
          variant="ghost"
          icon={copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          onClick={() => {
            void navigator.clipboard?.writeText(value.replace(/\s/g, '')).then(() => setCopied(true));
          }}
        >
          {copied ? 'Copied' : 'Copy key'}
        </Button>
      </div>
      <p className="mt-1 text-xs text-stone-500">Choose a time-based key if the app asks.</p>
    </details>
  );
}

/** Recovery codes, shown once: each lets its owner in once without the phone. */
export function RecoveryCodes({ codes, email }: { codes: string[]; email: string }) {
  const [copied, setCopied] = useState(false);
  const text = [
    `GeoBayan recovery codes${email ? ` for ${email}` : ''}`,
    'Each code signs you in once, instead of the code from your authenticator app.',
    '',
    ...codes,
    '',
    `Created ${new Date().toLocaleString()}`,
  ].join('\n');

  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'geobayan-recovery-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-4">
      <p className="text-sm font-semibold text-ink">Your recovery codes</p>
      <p className="mt-0.5 text-sm text-stone-600">
        If you lose your phone, each of these signs you in once. Keep them somewhere safe, such as a password manager or on paper. They won&apos;t be shown again.
      </p>
      <ul className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 rounded-xl bg-sand-50 p-3.5 font-mono text-[15px] tracking-wider text-ink ring-1 ring-inset ring-sand-200 sm:grid-cols-2">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" icon={<Download className="size-3.5" />} onClick={download}>
          Download
        </Button>
        <Button
          size="sm"
          variant="secondary"
          icon={copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          onClick={() => {
            void navigator.clipboard?.writeText(text).then(() => setCopied(true));
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
    </div>
  );
}
