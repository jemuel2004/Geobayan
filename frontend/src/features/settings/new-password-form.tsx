'use client';

import { Check, Eye, EyeOff, KeyRound, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/field';
import { api, errorMessage, useApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { User } from '@/lib/types';

/**
 * Changing your password: Settings > Password, and the screen shown after signing in with a temporary password. The
 * API signs the account out on its other devices and returns a new token for this one, which is kept.
 */
export function NewPasswordForm({ currentLabel = 'Current password', submitLabel = 'Change password', onDone }: { currentLabel?: string; submitLabel?: string; onDone?: () => void }) {
  const { updateUser } = useAuth();
  const { data: policy } = useApi<{ data: { minLength: number } }>('/auth/password-policy');
  const minLength = policy?.data.minLength ?? 8;
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const rules = [
    { ok: next.length >= minLength, text: `At least ${minLength} characters` },
    { ok: /[a-z]/i.test(next), text: 'Contains a letter' },
    { ok: /\d/.test(next), text: 'Contains a number' },
    { ok: next.length > 0 && next === confirm, text: 'Both new passwords match' },
  ];
  const valid = current.length > 0 && rules.every((r) => r.ok);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      // Other devices were signed out; the answer carries this one's new session cookie.
      const r = await api<{ user: User }>('/auth/change-password', { method: 'POST', body: { currentPassword: current, newPassword: next } });
      updateUser(r.user);
      setCurrent('');
      setNext('');
      setConfirm('');
      onDone?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const type = show ? 'text' : 'password';
  return (
    <form onSubmit={submit} className="space-y-4">
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <Field label={currentLabel} htmlFor="pw-current">
        <Input id="pw-current" type={type} autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="New password" htmlFor="pw-new">
          <Input id="pw-new" type={type} autoComplete="new-password" required value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <Field label="Repeat new password" htmlFor="pw-confirm">
          <Input id="pw-confirm" type={type} autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
      </div>
      <ul className="grid gap-1.5 rounded-2xl bg-sand-50 p-3.5 text-sm ring-1 ring-inset ring-sand-200 sm:grid-cols-2">
        {rules.map((r) => (
          <li key={r.text} className={r.ok ? 'flex items-center gap-2 text-leaf-700' : 'flex items-center gap-2 text-stone-500'}>
            {r.ok ? <Check className="size-4" aria-hidden /> : <X className="size-4 text-stone-300" aria-hidden />}
            {r.text}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={() => setShow((s) => !s)} icon={show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}>
          {show ? 'Hide passwords' : 'Show passwords'}
        </Button>
        <Button type="submit" loading={busy} disabled={!valid} icon={<KeyRound className="size-4" />}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
