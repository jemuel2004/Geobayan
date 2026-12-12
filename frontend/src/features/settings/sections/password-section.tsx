'use client';

import { LogOut } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useToast } from '@/components/ui/toast';
import { api, errorMessage, setToken } from '@/lib/api';
import { NewPasswordForm } from '../new-password-form';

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
