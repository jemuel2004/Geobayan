'use client';

import { Database } from 'lucide-react';
import type { ReactNode } from 'react';
import { PageHero } from '@/components/layout/page-hero';
import { Reveal } from '@/components/motion/reveal';
import { Alert, EmptyState, LoadingBlock } from '@/components/ui/feedback';
import { useApi } from '@/lib/api';
import { formatDate, formatNumber, KIND_LABEL } from '@/lib/format';
import type { Dataset } from '@/lib/types';

export function DataView() {
  const { data, error, isLoading } = useApi<{ data: Dataset[] }>('/public/datasets');
  const datasets = data?.data ?? [];
  return (
    <div>
      <PageHero
        eyebrow="Open data"
        title="Every source, out in the open."
        description="Each dataset lists its source, license and attribution, so you can check it and reuse it."
      />

      <div className="relative z-10 mx-auto -mt-10 max-w-5xl space-y-4 px-4 pb-24 sm:px-6">
        {error ? <Alert tone="danger">{error.message}</Alert> : null}
        {isLoading ? <LoadingBlock className="rounded-2xl bg-white shadow-soft" /> : null}
        {!isLoading && !datasets.length && !error ? (
          <EmptyState icon={<Database />} title="No datasets published yet" className="rounded-2xl bg-white shadow-soft">
            Datasets appear here once the LGU publishes them.
          </EmptyState>
        ) : null}
        <ul className="space-y-4">
          {datasets.map((d, i) => (
            <Reveal as="li" key={d.id} delay={Math.min(i, 4) * 60}>
              <article className="rounded-2xl bg-white p-5 shadow-soft ring-1 ring-sand-200 sm:p-7">
                <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                  <div className="min-w-0 flex-1 basis-64">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-brand-700">
                      {KIND_LABEL[d.kind] ?? d.kind}
                      {d.isDemo ? <span className="rounded-full bg-sun-50 px-2 py-0.5 text-xs font-semibold text-sun-700 ring-1 ring-inset ring-sun-200">Demo data</span> : null}
                    </p>
                    <h2 className="mt-1 text-xl font-semibold text-ink">{d.name}</h2>
                    {d.description ? <p className="mt-1.5 text-[15px] leading-relaxed text-stone-600">{d.description}</p> : null}
                  </div>
                  <p className="shrink-0 sm:text-right">
                    <span className="tabular block font-display text-3xl font-semibold text-ink">{formatNumber(d.recordCount)}</span>
                    <span className="text-sm text-stone-500">records</span>
                  </p>
                </div>

                <dl className="mt-6 grid gap-x-6 gap-y-4 border-t border-sand-200 pt-5 text-sm sm:grid-cols-2 lg:grid-cols-4">
                  <Meta label="License">{d.license ?? 'Not specified'}</Meta>
                  <Meta label="Published">{formatDate(d.publishedAt, false)}</Meta>
                  <Meta label="Coverage">{d.coverageArea ?? '—'}</Meta>
                  <Meta label="Source">
                    {d.sourceUrl ? (
                      <a href={d.sourceUrl} target="_blank" rel="noreferrer" className="-my-1 inline-block break-words py-1 font-semibold text-brand-700 underline-offset-2 hover:underline">
                        {d.sourceName ?? 'Link'}
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    ) : (
                      (d.sourceName ?? '—')
                    )}
                  </Meta>
                </dl>
                {d.attribution ? <p className="mt-4 text-xs leading-relaxed text-stone-500">{d.attribution}</p> : null}
              </article>
            </Reveal>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Meta({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-semibold text-stone-500">{label}</dt>
      <dd className="mt-0.5 break-words font-medium text-ink">{children}</dd>
    </div>
  );
}
