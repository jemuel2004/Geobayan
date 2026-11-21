'use client';

import { FileText } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { api, errorMessage } from '@/lib/api';

/** Saves the current analysis as a reproducible report and opens it. */
export function SaveReportButton({ body, disabled }: { body: Record<string, unknown>; disabled?: boolean }) {
  const router = useRouter();
  const { notify } = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="secondary"
      icon={<FileText className="size-4" />}
      loading={busy}
      disabled={disabled}
      onClick={async () => {
        setBusy(true);
        try {
          const r = await api<{ data: { id: string } }>('/reports', { method: 'POST', body });
          router.push(`/admin/reports/${r.data.id}`);
        } catch (err) {
          notify(errorMessage(err), 'error');
          setBusy(false);
        }
      }}
    >
      Save as report
    </Button>
  );
}
