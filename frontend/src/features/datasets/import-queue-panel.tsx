'use client';

import { Ban, LoaderCircle } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { api, useApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatNumber } from '@/lib/format';
import type { ImportJobSummary } from '@/lib/types';
import { describeImport, ProgressBar } from './import-progress';

/**
 * Imports waiting or running on the server, e.g. a batch started in the import window (which may
 * have been closed). Polls only while a dataset is importing.
 */
export function ImportQueuePanel({ active, onChange }: { active: boolean; onChange: () => void }) {
  const { can } = useAuth();
  const { data, mutate } = useApi<{ data: ImportJobSummary[] }>(active ? '/import-jobs?active=true' : null, { refreshInterval: 2000 });
  const jobs = active ? (data?.data ?? []) : [];
  const count = jobs.length;
  const previous = useRef(count);

  // A file finished: refresh the datasets list.
  useEffect(() => {
    if (count < previous.current) onChange();
    previous.current = count;
  }, [count, onChange]);

  if (!count) return null;
  const running = jobs.find((j) => j.status === 'running');
  const progress = running ? describeImport(running) : null;
  const waiting = jobs.filter((j) => j.status === 'queued');

  const cancelWaiting = async () => {
    await Promise.all(waiting.map((j) => api(`/import-jobs/${j.id}/cancel`, { method: 'POST' }).catch(() => undefined)));
    void mutate();
    onChange();
  };

  return (
    <section aria-live="polite" aria-label="Imports in progress" className="mb-5 flex flex-wrap items-center gap-4 rounded-2xl border border-brand-200 bg-brand-50/60 p-4">
      <LoaderCircle className="size-6 shrink-0 animate-spin text-brand-600" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold text-ink">{running ? `Importing ${running.fileName}` : 'Starting the next import…'}</p>
        <p className="text-sm text-stone-600">
          {running && progress ? `${progress.text} · into ${running.datasetName}` : null}
          {waiting.length ? `${running ? ' · ' : ''}${formatNumber(waiting.length)} more ${waiting.length === 1 ? 'file' : 'files'} waiting` : null}
        </p>
        {running && progress?.share != null ? <ProgressBar value={progress.share} label={`Progress of ${running.fileName}`} className="mt-2 max-w-md" /> : null}
      </div>
      {can('planner') && waiting.length ? (
        <Button size="sm" variant="secondary" icon={<Ban className="size-3.5" />} onClick={() => void cancelWaiting()}>
          Cancel waiting
        </Button>
      ) : null}
    </section>
  );
}
