'use client';

import { LogOut, RotateCcw, Smartphone, Trash2, Unlock, UserCog, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DataTable } from '@/components/ui/data-table';
import { Dialog } from '@/components/ui/dialog';
import { Alert, LoadingBlock } from '@/components/ui/feedback';
import { Checkbox, Field, Input, Select } from '@/components/ui/field';
import { PageHeader } from '@/components/ui/page-header';
import { useToast } from '@/components/ui/toast';
import { UserAvatar } from '@/components/ui/user-avatar';
import { api, errorMessage, useApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate } from '@/lib/format';
import type { Role, UserRow } from '@/lib/types';

const ROLE_INFO: Record<Role, { label: string; text: string }> = {
  admin: { label: 'Administrator', text: 'Everything, including users, settings and publishing to the public portal.' },
  planner: { label: 'Planner', text: 'Import and clean datasets, edit facilities, run analyses and reports.' },
  viewer: { label: 'Viewer', text: 'Read-only access to maps, analyses and reports (e.g. barangay officials).' },
};

function UserDialog({ open, user, onClose, onSaved }: { open: boolean; user: UserRow | null; onClose: () => void; onSaved: () => void }) {
  const { user: me } = useAuth();
  // Your own sign-in email is changed in Settings > My profile (confirmed with your password).
  const isMe = user !== null && user.id === me?.id;
  const { notify } = useToast();
  const { data: policy } = useApi<{ data: { minLength: number } }>(open ? '/auth/password-policy' : null);
  const minLength = policy?.data.minLength ?? 8;
  const [form, setForm] = useState({ email: '', fullName: '', role: 'viewer' as Role, organization: '', isActive: true, password: '', temporary: true });
  const [signingOut, setSigningOut] = useState(false);
  // Two-step sign-in reset (lost phone): asks once more inline before it happens.
  const [resetStep, setResetStep] = useState<'idle' | 'confirm' | 'busy' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setResetStep('idle');
    setForm(
      user
        ? { email: user.email, fullName: user.fullName, role: user.role, organization: user.organization ?? '', isActive: user.isActive, password: '', temporary: true }
        : { email: '', fullName: '', role: 'viewer', organization: '', isActive: true, password: '', temporary: true },
    );
  }, [open, user]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (user) {
        await api(`/users/${user.id}`, {
          method: 'PATCH',
          body: {
            ...(isMe ? {} : { email: form.email }),
            fullName: form.fullName,
            role: form.role,
            organization: form.organization || null,
            isActive: form.isActive,
            ...(form.password ? { password: form.password, mustChangePassword: form.temporary } : {}),
          },
        });
      } else {
        await api('/users', {
          method: 'POST',
          body: {
            email: form.email,
            fullName: form.fullName,
            role: form.role,
            organization: form.organization || null,
            password: form.password,
            mustChangePassword: form.temporary,
          },
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={user ? `Edit ${user.fullName}` : 'Add a user'}
      footer={
        <>
          {user && !isMe ? (
            <Button
              variant="ghost"
              className="mr-auto"
              loading={signingOut}
              icon={<LogOut className="size-4" />}
              onClick={async () => {
                setSigningOut(true);
                try {
                  await api(`/users/${user.id}/sign-out`, { method: 'POST' });
                  notify(`${user.fullName} was signed out on every device`);
                } catch (err) {
                  notify(errorMessage(err), 'error');
                } finally {
                  setSigningOut(false);
                }
              }}
            >
              Sign out everywhere
            </Button>
          ) : null}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="user-form" loading={busy}>
            {user ? 'Save' : 'Create user'}
          </Button>
        </>
      }
    >
      <form id="user-form" onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        {error ? <Alert tone="danger" className="sm:col-span-2">{error}</Alert> : null}
        <Field label="Full name">
          <Input required minLength={2} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
        </Field>
        <Field
          label="Email"
          hint={
            isMe ? (
              <>
                Change your own email in{' '}
                <Link href="/admin/settings/profile" className="font-semibold text-brand-700 hover:underline">
                  My profile
                </Link>
                .
              </>
            ) : user ? (
              'They sign in with this email.'
            ) : undefined
          }
        >
          <Input type="email" required disabled={isMe} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </Field>
        <Field label="Role" hint={ROLE_INFO[form.role].text}>
          <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
            {(Object.keys(ROLE_INFO) as Role[]).map((r) => (
              <option key={r} value={r}>
                {ROLE_INFO[r].label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Office / organization">
          <Input value={form.organization} onChange={(e) => setForm({ ...form, organization: e.target.value })} placeholder="MPDO, Brgy. San Isidro, MDRRMO…" />
        </Field>
        {isMe ? (
          <p className="self-end pb-2 text-xs text-stone-500 sm:col-span-1">
            Change your own password in{' '}
            <Link href="/admin/settings/password" className="font-semibold text-brand-700 hover:underline">
              Settings &gt; Password
            </Link>
            .
          </p>
        ) : (
          <Field
            label={user ? 'Reset password (optional)' : 'Initial password'}
            hint={`At least ${minLength} characters with letters and numbers.${user ? ' A reset signs them out and lifts a sign-in block.' : ''}`}
          >
            <Input type="password" autoComplete="new-password" required={!user} minLength={minLength} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </Field>
        )}
        {user ? (
          <div className="flex items-end pb-2">
            <Checkbox label="Account active" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
          </div>
        ) : null}
        {!isMe && (form.password || !user) ? (
          <Checkbox
            className="sm:col-span-2"
            label="Temporary: they choose their own password when they sign in"
            checked={form.temporary}
            onChange={(e) => setForm({ ...form, temporary: e.target.checked })}
          />
        ) : null}
        {user && !isMe && user.twoFactorEnabled && resetStep !== 'done' ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sand-50 px-3.5 py-2.5 ring-1 ring-inset ring-sand-200 sm:col-span-2">
            <p className="flex min-w-0 items-center gap-2 text-sm text-stone-600">
              <Smartphone className="size-4 shrink-0 text-stone-500" aria-hidden />
              {resetStep === 'idle' ? 'Two-step sign-in is on. Lost or new phone?' : 'They will sign in with their password only, then set it up again. Reset?'}
            </p>
            <div className="flex gap-1.5">
              {resetStep === 'idle' ? (
                <Button size="sm" variant="secondary" icon={<RotateCcw className="size-3.5" />} onClick={() => setResetStep('confirm')}>
                  Reset two-step sign-in
                </Button>
              ) : (
                <>
                  <Button size="sm" variant="ghost" disabled={resetStep === 'busy'} onClick={() => setResetStep('idle')}>
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    loading={resetStep === 'busy'}
                    onClick={async () => {
                      setResetStep('busy');
                      try {
                        await api(`/users/${user.id}/reset-two-factor`, { method: 'POST' });
                        notify(`Two-step sign-in reset for ${user.fullName}`);
                        setResetStep('done');
                        onSaved();
                      } catch (err) {
                        notify(errorMessage(err), 'error');
                        setResetStep('confirm');
                      }
                    }}
                  >
                    Reset
                  </Button>
                </>
              )}
            </div>
          </div>
        ) : null}
      </form>
    </Dialog>
  );
}

export function UsersView() {
  const { user: me } = useAuth();
  const { notify } = useToast();
  const { data, error, isLoading, mutate } = useApi<{ data: UserRow[] }>('/users');
  const [editing, setEditing] = useState<UserRow | 'new' | null>(null);
  const [toDelete, setToDelete] = useState<UserRow | null>(null);

  return (
    <div>
      <PageHeader
        title="Users"
        description="Staff accounts and what each role can change."
        icon={<UserCog />}
        actions={
          <Button icon={<UserPlus className="size-4" />} onClick={() => setEditing('new')}>
            Add user
          </Button>
        }
      />
      {error ? <Alert tone="danger">{error.message}</Alert> : null}
      <Card className="overflow-hidden">
        {isLoading && !data ? (
          <LoadingBlock />
        ) : (
          <DataTable
            rows={data?.data ?? []}
            rowKey={(u) => u.id}
            onRowClick={(u) => setEditing(u)}
            columns={[
              {
                key: 'name',
                header: 'Name',
                render: (u) => (
                  <span className="flex items-center gap-3">
                    <UserAvatar
                      name={u.fullName}
                      avatarId={u.avatarId}
                      className="size-10 text-xs"
                      fallbackClassName={
                        u.role === 'admin'
                          ? 'bg-gradient-to-br from-brand-400 to-brand-700'
                          : u.role === 'planner'
                            ? 'bg-gradient-to-br from-ube-300 to-ube-600'
                            : 'bg-gradient-to-br from-stone-300 to-stone-500'
                      }
                    />
                    <span className="min-w-0">
                      <span className="block font-semibold text-ink">
                        {u.fullName} {u.id === me?.id ? <span className="text-xs font-normal text-stone-500">(you)</span> : null}
                      </span>
                      <span className="block text-xs text-stone-500">{u.email}</span>
                    </span>
                  </span>
                ),
              },
              { key: 'role', header: 'Role', render: (u) => <Badge tone={u.role === 'admin' ? 'brand' : 'neutral'}>{ROLE_INFO[u.role].label}</Badge> },
              { key: 'org', header: 'Office', render: (u) => u.organization ?? '—' },
              {
                key: 'status',
                header: 'Status',
                render: (u) => (
                  <div className="flex flex-wrap gap-1">
                    {u.isActive ? <Badge tone="success">Active</Badge> : <Badge tone="danger">Disabled</Badge>}
                    {u.blockedUntil ? <Badge tone="danger">Sign-in blocked</Badge> : null}
                    {u.mustChangePassword ? <Badge tone="warning">Temporary password</Badge> : null}
                    {u.twoFactorEnabled ? <Badge tone="brand">Two-step</Badge> : null}
                  </div>
                ),
              },
              { key: 'login', header: 'Last sign-in', render: (u) => <span className="whitespace-nowrap text-stone-600">{formatDate(u.lastLoginAt)}</span> },
              {
                key: 'actions',
                header: <span className="sr-only">Actions</span>,
                render: (u) =>
                  u.id !== me?.id ? (
                    <div className="flex justify-end gap-1">
                      {u.blockedUntil ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<Unlock className="size-3.5" />}
                          onClick={async (e) => {
                            e.stopPropagation();
                            try {
                              await api(`/users/${u.id}/unblock`, { method: 'POST' });
                              notify(`${u.fullName} can sign in again`);
                              void mutate();
                            } catch (err) {
                              notify(errorMessage(err), 'error');
                            }
                          }}
                        >
                          Unblock
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<Trash2 className="size-3.5" />}
                        aria-label={`Delete ${u.fullName}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setToDelete(u);
                        }}
                      />
                    </div>
                  ) : null,
              },
            ]}
          />
        )}
      </Card>
      <UserDialog open={editing !== null} user={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => void mutate()} />
      <ConfirmDialog
        open={toDelete !== null}
        onClose={() => setToDelete(null)}
        danger
        title="Delete user?"
        confirmLabel="Delete user"
        message={<p>{toDelete?.fullName} will no longer be able to sign in. Their audit history is kept.</p>}
        onConfirm={async () => {
          try {
            await api(`/users/${toDelete!.id}`, { method: 'DELETE' });
            notify('User deleted');
            void mutate();
          } catch (err) {
            notify(errorMessage(err), 'error');
          }
        }}
      />
    </div>
  );
}
