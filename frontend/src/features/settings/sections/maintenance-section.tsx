'use client';

import { GitBranch, MapPinned, Play, Users } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { IconTile, type Accent } from '@/components/ui/icon-tile';
import { useToast } from '@/components/ui/toast';
import { api, errorMessage } from '@/lib/api';
import { formatNumber } from '@/lib/format';

const TASKS: { task: string; label: string; text: string; icon: ReactNode; accent: Accent }[] = [
  {
    task: 'refresh-population',
    label: 'Refresh population roll-ups',
    text: 'Re-adds barangay census figures up to cities, provinces and regions.',
    icon: <Users />,
    accent: 'sun',
  },
  {
    task: 'rebuild-hierarchy',
    label: 'Rebuild boundary hierarchy',
    text: 'Re-links barangays, cities, provinces and regions after loading boundaries.',
    icon: <GitBranch />,
    accent: 'ocean',
  },
  {
    task: 'reassign-facilities',
    label: 'Re-assign facilities to barangays',
    text: 'Finds the barangay of every facility again (after boundary changes).',
    icon: <MapPinned />,
    accent: 'coral',
  },
];

/** Recompute derived data after loading data directly into the database (e.g. with the gis-processing pipeline). */
export function MaintenanceSection() {
  const { notify } = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (task: string, label: string) => {
    setBusy(task);
    try {
      const r = await api<{ durationMs: number }>(`/settings/maintenance/${task}`, { method: 'POST' });
      notify(`${label} finished in ${formatNumber(r.durationMs / 1000, 1)} s`);
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="divide-y divide-sand-100">
      {TASKS.map((t) => (
        <div key={t.task} className="flex flex-wrap items-center gap-4 p-5">
          <IconTile icon={t.icon} accent={t.accent} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-ink">{t.label}</p>
            <p className="text-sm text-stone-500">{t.text}</p>
          </div>
          <Button variant="secondary" icon={<Play className="size-3.5" />} loading={busy === t.task} disabled={busy !== null} onClick={() => run(t.task, t.label)}>
            Run
          </Button>
        </div>
      ))}
    </Card>
  );
}
