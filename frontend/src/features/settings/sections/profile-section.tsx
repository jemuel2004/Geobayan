'use client';

import clsx from 'clsx';
import { Camera, ImageUp, Save, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState, type DragEvent, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Alert } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/field';
import { ImageEditorDialog } from '@/components/ui/image-editor-dialog';
import { useToast } from '@/components/ui/toast';
import { UserAvatar } from '@/components/ui/user-avatar';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { AVATAR_ACCEPT, AVATAR_MAX, fileFromBlob, type PreparedImage } from '@/lib/image';
import type { Role, User } from '@/lib/types';

const ROLE_LABEL: Record<Role, string> = { admin: 'Administrator', planner: 'Planner', viewer: 'Viewer' };

export function ProfileSection() {
  const { user, updateUser } = useAuth();
  const { notify } = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [form, setForm] = useState({ fullName: user?.fullName ?? '', organization: user?.organization ?? '', email: user?.email ?? '', currentPassword: '' });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  if (!user) return null;
  // Administrators change their own sign-in email here (confirmed with their password); others ask an administrator.
  const isAdmin = user.role === 'admin';
  const emailChanged = isAdmin && form.email.trim().toLowerCase() !== user.email.toLowerCase();
  const changed = form.fullName.trim() !== user.fullName || form.organization.trim() !== (user.organization ?? '') || emailChanged;

  /** Only runs when the user presses Save in the editor. */
  const uploadPhoto = async ({ blob }: PreparedImage) => {
    const body = new FormData();
    body.append('file', fileFromBlob(blob, 'profile-photo'));
    const r = await api<{ user: User }>('/auth/me/avatar', { method: 'PUT', form: body });
    updateUser(r.user);
    setFile(null);
    notify('Profile photo saved');
  };

  const removePhoto = async () => {
    try {
      const r = await api<{ user: User }>('/auth/me/avatar', { method: 'DELETE' });
      updateUser(r.user);
      notify('Profile photo removed');
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };

  const saveDetails = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const r = await api<{ user: User }>('/auth/me', {
        method: 'PATCH',
        body: {
          fullName: form.fullName.trim(),
          organization: form.organization.trim() || null,
          ...(emailChanged ? { email: form.email.trim(), currentPassword: form.currentPassword } : {}),
        },
      });
      updateUser(r.user);
      setForm({ fullName: r.user.fullName, organization: r.user.organization ?? '', email: r.user.email, currentPassword: '' });
      notify(emailChanged ? `Email changed. Sign in with ${r.user.email} from now on.` : 'Profile updated');
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) setFile(dropped);
  };

  return (
    <div className="space-y-5">
      <Card>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={clsx(
            'relative overflow-hidden rounded-2xl transition',
            dragging && 'ring-4 ring-inset ring-brand-300',
          )}
        >
          <div aria-hidden className="h-24 bg-gradient-to-br from-brand-600 via-brand-800 to-brand-950" />
          <div className="flex flex-col items-center gap-5 px-6 pb-6 sm:flex-row sm:items-end">
            <div className="relative -mt-14">
              <UserAvatar name={user.fullName} avatarId={user.avatarId} className="size-28 text-3xl ring-4 ring-surface shadow-lift" />
              <button
                type="button"
                onClick={() => input.current?.click()}
                className="absolute bottom-1 right-1 flex size-9 items-center justify-center rounded-full bg-brand-600 text-white shadow-md ring-4 ring-surface transition hover:bg-brand-700"
                aria-label="Change profile photo"
              >
                <Camera className="size-4" />
              </button>
            </div>
            <div className="min-w-0 flex-1 text-center sm:pb-1 sm:text-left">
              <h3 className="truncate text-xl font-semibold text-ink">{user.fullName}</h3>
              <p className="truncate text-sm text-stone-500">{user.email}</p>
              <Badge tone="brand" className="mt-1.5">
                {ROLE_LABEL[user.role]}
              </Badge>
            </div>
            <div className="flex flex-wrap justify-center gap-2 sm:pb-1">
              <Button size="sm" icon={<ImageUp className="size-4" />} onClick={() => input.current?.click()}>
                {user.avatarId ? 'Change photo' : 'Upload photo'}
              </Button>
              {user.avatarId ? (
                <Button size="sm" variant="secondary" icon={<Trash2 className="size-3.5" />} onClick={() => setConfirmRemove(true)}>
                  Remove
                </Button>
              ) : null}
            </div>
          </div>
          <p className="border-t border-sand-100 px-6 py-3 text-xs text-stone-500">
            PNG, JPG or WebP, or drop an image here. You crop it before saving; it is kept in HD (up to {AVATAR_MAX} × {AVATAR_MAX} px).
          </p>
          <input
            ref={input}
            type="file"
            aria-label="Photo file"
            accept={AVATAR_ACCEPT}
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const chosen = e.target.files?.[0];
              e.target.value = '';
              if (chosen) setFile(chosen);
            }}
          />
        </div>
      </Card>

      <Card>
        <CardHeader title="Personal details" subtitle="Shown in the admin portal and the audit log" />
        <CardBody>
          <form onSubmit={saveDetails} className="grid gap-4 sm:grid-cols-2">
            {formError ? <Alert tone="danger" className="sm:col-span-2">{formError}</Alert> : null}
            <Field label="Full name" htmlFor="profile-name">
              <Input
                id="profile-name"
                required
                minLength={2}
                maxLength={120}
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              />
            </Field>
            <Field label="Office / organization" htmlFor="profile-org">
              <Input
                id="profile-org"
                maxLength={160}
                placeholder="MPDO, Brgy. San Isidro, MDRRMO…"
                value={form.organization}
                onChange={(e) => setForm({ ...form, organization: e.target.value })}
              />
            </Field>
            {isAdmin ? (
              <Field label="Email" htmlFor="profile-email" hint="You sign in with this email.">
                <Input
                  id="profile-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </Field>
            ) : (
              <Field label="Email" hint="Ask an administrator to change your email or role.">
                <Input value={user.email} disabled />
              </Field>
            )}
            <Field
              label="Role"
              hint={
                isAdmin ? (
                  <>
                    Roles are changed on the{' '}
                    <Link href="/admin/users" className="font-semibold text-brand-700 hover:underline">
                      Users
                    </Link>{' '}
                    page.
                  </>
                ) : undefined
              }
            >
              <Input value={ROLE_LABEL[user.role]} disabled />
            </Field>
            {emailChanged ? (
              <Field label="Current password" htmlFor="profile-password" hint="Needed to change the email you sign in with.">
                <Input
                  id="profile-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={form.currentPassword}
                  onChange={(e) => setForm({ ...form, currentPassword: e.target.value })}
                />
              </Field>
            ) : null}
            <div className="flex justify-end sm:col-span-2">
              <Button type="submit" loading={saving} disabled={!changed} icon={<Save className="size-4" />}>
                Save details
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>

      <ImageEditorDialog file={file} mode="avatar" onCancel={() => setFile(null)} onSave={uploadPhoto} />
      <ConfirmDialog
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        danger
        title="Remove profile photo?"
        confirmLabel="Remove photo"
        message={<p>Your initials will be shown instead. You can upload a new photo at any time.</p>}
        onConfirm={removePhoto}
      />
    </div>
  );
}
