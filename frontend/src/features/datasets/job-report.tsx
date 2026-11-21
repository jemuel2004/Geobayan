'use client';

import { Badge } from '@/components/ui/badge';
import { DataTable } from '@/components/ui/data-table';
import { Alert } from '@/components/ui/feedback';
import { formatBytes, formatDate, formatNumber } from '@/lib/format';
import type { ImportJob } from '@/lib/types';
import { describeImport, ProgressBar } from './import-progress';

export function JobStatusBadge({ status }: { status: ImportJob['status'] }) {
  const tone = status === 'completed' ? 'success' : status === 'failed' ? 'danger' : 'brand';
  return <Badge tone={tone}>{status === 'running' ? 'Importing…' : status.charAt(0).toUpperCase() + status.slice(1)}</Badge>;
}

function RunningProgress({ job }: { job: ImportJob }) {
  const p = describeImport(job);
  return (
    <div className="space-y-1.5" aria-live="polite">
      <p className="text-sm text-stone-700">{p.text}</p>
      {p.share != null ? <ProgressBar value={p.share} label={`Progress of ${job.fileName}`} className="max-w-md" /> : null}
    </div>
  );
}

/** Cleaning / validation report of one import. */
export function JobReport({ job }: { job: ImportJob }) {
  const stats = [
    { label: 'Rows read', value: job.totalRows },
    { label: 'Valid', value: job.validRows },
    { label: 'New records', value: job.insertedRows },
    { label: 'Updated', value: job.updatedRows },
    { label: 'Duplicates skipped', value: job.duplicateRows },
    { label: 'Invalid', value: job.invalidRows },
    { label: 'Auto-corrected', value: job.fixedRows },
  ];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm text-stone-600">
        <JobStatusBadge status={job.status} />
        <span className="font-medium text-stone-800">{job.fileName}</span>
        <span>· {formatBytes(job.fileSize)}</span>
        <span>· {formatDate(job.createdAt)}</span>
      </div>
      {job.errorMessage ? <Alert tone="danger" title="Import failed">{job.errorMessage}</Alert> : null}
      {job.status === 'running' ? <RunningProgress job={job} /> : null}
      <dl className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2">
        {stats.map((s) => (
          <div key={s.label} className="rounded-md bg-stone-50 px-3 py-2">
            <dt className="text-[11px] text-stone-500">{s.label}</dt>
            <dd className="text-base font-semibold text-stone-900">{formatNumber(s.value)}</dd>
          </div>
        ))}
      </dl>
      {job.warnings.length ? (
        <Alert tone="warning" title="Warnings">
          <ul className="list-disc pl-4">
            {job.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Alert>
      ) : null}
      {job.errors.length ? (
        <div>
          <p className="mb-1 text-sm font-medium text-stone-800">
            Rejected rows {job.invalidRows > job.errors.length ? `(first ${job.errors.length} of ${formatNumber(job.invalidRows)})` : ''}
          </p>
          <div className="rounded-md border border-stone-200">
            <DataTable
              dense
              maxHeight={220}
              rows={job.errors}
              rowKey={(r) => `${r.row}:${r.message}`}
              columns={[
                { key: 'row', header: 'Row', align: 'right', className: 'w-16' },
                { key: 'message', header: 'Problem' },
              ]}
            />
          </div>
        </div>
      ) : null}
      {job.duplicates.length ? (
        <div>
          <p className="mb-1 text-sm font-medium text-stone-800">
            Duplicates {job.duplicateRows > job.duplicates.length ? `(first ${job.duplicates.length} of ${formatNumber(job.duplicateRows)})` : ''}
          </p>
          <div className="rounded-md border border-stone-200">
            <DataTable
              dense
              maxHeight={220}
              rows={job.duplicates}
              rowKey={(r) => `${r.row}:${r.reason}`}
              columns={[
                { key: 'row', header: 'Row', align: 'right', className: 'w-16' },
                { key: 'name', header: 'Name', render: (r) => r.name ?? '—' },
                { key: 'reason', header: 'Why' },
              ]}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
