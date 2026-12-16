'use client';

import clsx from 'clsx';
import { CircleCheck, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { IconTile } from '@/components/ui/icon-tile';
import { formatNumber } from '@/lib/format';
import type { Dataset, DatasetKind } from '@/lib/types';
import { KIND_INFO, KIND_ORDER, recordsByKind } from './kinds';

/** The three imports a new system needs, in order. Hidden once every kind holds data. */
export function LoadGuide({ datasets, onImport }: { datasets: Dataset[]; onImport: (kind: DatasetKind) => void }) {
  const records = recordsByKind(datasets);
  const next = KIND_ORDER.find((k) => records[k] === 0);
  if (!next) return null;
  const done = KIND_ORDER.filter((k) => records[k] > 0).length;

  return (
    <section aria-labelledby="load-guide-title" className="mb-6 rounded-3xl border border-stone-200/80 bg-surface p-5 shadow-soft sm:p-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="load-guide-title" className="font-display text-lg font-semibold text-ink">
            Load your data in 3 steps
          </h2>
          <p className="text-sm text-stone-500">Every map, analysis and report uses these three kinds of data.</p>
        </div>
        <p className="tabular text-sm font-semibold text-stone-500">{done} of 3 done</p>
      </div>
      <ol className="grid gap-3 md:grid-cols-3">
        {KIND_ORDER.map((kind, i) => {
          const info = KIND_INFO[kind];
          const loaded = records[kind] > 0;
          const current = kind === next;
          return (
            <li
              key={kind}
              className={clsx(
                'flex flex-col rounded-2xl p-4 ring-1 ring-inset',
                loaded ? 'bg-leaf-50/50 ring-leaf-100' : current ? 'bg-brand-50/50 ring-brand-200' : 'bg-sand-50/60 ring-sand-200/80',
              )}
            >
              <div className="flex items-center gap-3">
                <IconTile icon={info.icon} accent={info.accent} />
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-stone-400">Step {i + 1}</p>
                  <p className="font-semibold text-ink">{info.title}</p>
                </div>
                {loaded ? <CircleCheck className="ml-auto size-5 shrink-0 text-leaf-600" aria-label="Done" /> : null}
              </div>
              <p className="mt-2.5 flex-1 text-sm text-stone-600">{info.why}</p>
              <div className="mt-3">
                {loaded ? (
                  <p className="text-sm font-semibold text-leaf-700">{formatNumber(records[kind])} records loaded</p>
                ) : (
                  <Button size="sm" variant={current ? 'primary' : 'secondary'} icon={<Upload className="size-3.5" />} onClick={() => onImport(kind)}>
                    Import {info.title.toLowerCase()}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
