import clsx from 'clsx';
import { formatNumber } from '@/lib/format';
import type { ImportJob } from '@/lib/types';

type Progress = Pick<ImportJob, 'phase' | 'totalRows' | 'progressDone' | 'progressTotal'>;

/** What a running import is doing, in words, and the share of that step done (null = not known yet). */
export function describeImport(job: Progress): { text: string; share: number | null } {
  const share = job.progressTotal > 0 ? Math.min(job.progressDone / job.progressTotal, 1) : null;
  switch (job.phase) {
    case 'saving':
      return { text: `Saving ${formatNumber(job.progressDone)} of ${formatNumber(job.progressTotal)} rows`, share };
    case 'linking':
      return { text: share === null ? 'Linking facilities to barangays…' : `Linking facilities to barangays · ${Math.round(share * 100)}%`, share };
    case 'finishing':
      return { text: 'Finishing up…', share: null };
    default:
      return { text: `Reading the file · ${formatNumber(job.totalRows)} rows read`, share: null };
  }
}

/** How far one running file is, 0-1, for an overall bar: reading is the start, finishing the end. */
export function importShare(job: Progress): number {
  if (job.phase === 'finishing') return 1;
  if (job.phase === 'saving' || job.phase === 'linking') return describeImport(job).share ?? 0;
  return 0;
}

export function ProgressBar({ value, label, className }: { value: number; label: string; className?: string }) {
  const pct = Math.round(Math.min(Math.max(value, 0), 1) * 100);
  return (
    <div
      className={clsx('h-1.5 overflow-hidden rounded-full bg-surface ring-1 ring-inset ring-brand-100', className)}
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <div className="h-full rounded-full bg-brand-500 transition-[width] duration-700" style={{ width: `${pct}%` }} />
    </div>
  );
}
