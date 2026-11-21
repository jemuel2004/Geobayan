'use client';

import clsx from 'clsx';
import { Boxes, CalendarDays, Database, ExternalLink, FlaskConical, Map as MapIcon, MapPinned, Scale, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { PageHero } from '@/components/layout/page-hero';
import { Reveal } from '@/components/motion/reveal';
import { Alert, EmptyState, LoadingBlock } from '@/components/ui/feedback';
import { IconTile, type Accent } from '@/components/ui/icon-tile';
import { useApi } from '@/lib/api';
import { formatDate, formatNumber, KIND_LABEL } from '@/lib/format';
import type { Dataset } from '@/lib/types';

const KIND_STYLE: Record<string, { icon: ReactNode; accent: Accent }> = {
  facilities: { icon: <MapPinned />, accent: 'coral' },
  boundaries: { icon: <MapIcon />, accent: 'ocean' },
  population: { icon: <Users />, accent: 'sun' },
};

export function DataView() {
  const { data, error, isLoading } = useApi<{ data: Dataset[] }>('/public/datasets');
  const datasets = data?.data ?? [];
  return (
    <div>
      <PageHero
        eyebrow="Open data"
        title={
          <>
            Every source, <span className="text-gradient">out in the open.</span>
          </>
        }
        description="Each dataset lists its source, license and attribution, so you can reuse it."
      />

      <div className="relative z-10 mx-auto -mt-10 max-w-5xl space-y-4 px-4 pb-24 sm:px-6">
        {error ? <Alert tone="danger">{error.message}</Alert> : null}
        {isLoading ? <LoadingBlock className="rounded-3xl bg-white shadow-soft" /> : null}
        {!isLoading && !datasets.length && !error ? (
          <EmptyState icon={<Database />} title="No datasets published yet" className="rounded-3xl bg-white shadow-soft">
            Datasets appear here once the LGU publishes them.
          </EmptyState>
        ) : null}
        <ul className="space-y-4">
          {datasets.map((d, i) => {
            const kind = KIND_STYLE[d.kind] ?? { icon: <Boxes />, accent: 'ube' as Accent };
            return (
              <Reveal as="li" key={d.id} delay={Math.min(i, 4) * 80}>
                <article className="group rounded-3xl bg-white p-5 shadow-soft ring-1 ring-stone-200/70 transition duration-300 hover:-translate-y-0.5 hover:shadow-lift sm:p-6">
                  <div className="flex items-start gap-4">
                    <IconTile icon={kind.icon} accent={kind.accent} size="lg" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">{KIND_LABEL[d.kind]}</span>
                        {d.isDemo ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-sun-50 px-2 py-0.5 text-[11px] font-semibold text-sun-700 ring-1 ring-inset ring-sun-200">
                            <FlaskConical className="size-3" aria-hidden /> Demo
                          </span>
                        ) : null}
                      </div>
                      <h2 className="mt-0.5 text-lg font-semibold text-ink">{d.name}</h2>
                      {d.description ? <p className="mt-1 line-clamp-2 text-sm text-stone-500">{d.description}</p> : null}
                    </div>
                    <div className="hidden text-right sm:block">
                      <p className="font-display text-2xl font-semibold text-ink">{formatNumber(d.recordCount)}</p>
                      <p className="text-xs text-stone-500">records</p>
                    </div>
                  </div>

                  <ul className="mt-5 flex flex-wrap gap-2 text-[13px]">
                    <Meta icon={<Scale />} label="License">
                      {d.license ?? 'Not specified'}
                    </Meta>
                    <Meta icon={<CalendarDays />} label="Published">
                      {formatDate(d.publishedAt, false)}
                    </Meta>
                    {d.coverageArea ? (
                      <Meta icon={<MapIcon />} label="Coverage">
                        {d.coverageArea}
                      </Meta>
                    ) : null}
                    <Meta icon={<Database />} label="Source">
                      {d.sourceUrl ? (
                        <a href={d.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline">
                          {d.sourceName ?? 'Link'} <ExternalLink className="size-3" aria-hidden />
                        </a>
                      ) : (
                        d.sourceName ?? '—'
                      )}
                    </Meta>
                    <Meta icon={<Boxes />} label="Records" className="sm:hidden">
                      {formatNumber(d.recordCount)}
                    </Meta>
                  </ul>
                  {d.attribution ? <p className="mt-3 rounded-xl bg-sand-50 px-3 py-2 text-xs text-stone-500">{d.attribution}</p> : null}
                </article>
              </Reveal>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function Meta({ icon, label, children, className }: { icon: ReactNode; label: string; children: ReactNode; className?: string }) {
  return (
    <li className={clsx('inline-flex items-center gap-1.5 rounded-full bg-sand-50 px-3 py-1.5 text-stone-700 ring-1 ring-inset ring-sand-200', className)}>
      <span className="text-stone-400 [&_svg]:size-3.5" aria-hidden>
        {icon}
      </span>
      <span className="sr-only">{label}:</span>
      {children}
    </li>
  );
}
