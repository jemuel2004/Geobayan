'use client';

import { Gauge, Map as MapIcon, MapPinned, MapPin, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { AreaPicker } from '@/components/area-picker';
import { BarListChart } from '@/components/charts/bar-list-chart';
import { ChartFrame } from '@/components/charts/chart-frame';
import { PageHero } from '@/components/layout/page-hero';
import { Reveal } from '@/components/motion/reveal';
import { DataTable } from '@/components/ui/data-table';
import { Alert, EmptyState, LoadingBlock } from '@/components/ui/feedback';
import { InfoTip } from '@/components/ui/info-tip';
import { StatTile } from '@/components/ui/stat-tile';
import { qs, useApi } from '@/lib/api';
import { formatCompact, formatNumber, LEVEL_LABEL } from '@/lib/format';
import { useCategories } from '@/lib/hooks';
import type { AreaDetail, AreaStatRow, AreaStatsSummary, Level, Overview } from '@/lib/types';

const NEXT_LEVEL: Record<Level, Level | null> = { region: 'province', province: 'municipality', municipality: 'barangay', barangay: null };

export function StatisticsView() {
  const [areaCode, setAreaCode] = useState('');
  const { categories } = useCategories(true);
  const { data: areaData } = useApi<{ data: AreaDetail }>(areaCode ? `/public/boundaries/${areaCode}` : null);
  const area = areaCode ? areaData?.data : undefined;
  const childLevel: Level | null = !areaCode ? 'region' : area ? NEXT_LEVEL[area.level] : null;

  const { data, error, isLoading, isValidating } = useApi<{ data: AreaStatRow[]; summary: AreaStatsSummary }>(
    childLevel ? `/public/statistics${qs({ level: childLevel, parent: areaCode || undefined })}` : null,
  );
  const { data: national } = useApi<{ data: Overview }>(!areaCode ? '/public/summary' : null);

  const rows = useMemo(() => data?.data ?? [], [data]);
  const ranked = useMemo(
    () =>
      rows
        .filter((r) => r.facilitiesPer10k !== null)
        .map((r) => ({ label: r.name, value: r.facilitiesPer10k! }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 25),
    [rows],
  );

  // Category breakdown of the selected area (or the whole country).
  const categoryData = useMemo(() => {
    const counts = area ? area.facilityCounts : (national?.data.byCategory ?? []).map((c) => ({ categoryCode: c.code, count: c.count }));
    return counts
      .map((c) => ({ label: categories.find((k) => k.code === c.categoryCode)?.name ?? c.categoryCode, value: c.count }))
      .filter((c) => c.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [area, national, categories]);

  return (
    <div>
      <PageHero
        eyebrow="Statistics"
        title={
          <>
            Compare areas, <span className="text-gradient">side by side.</span>
          </>
        }
        description="Population and mapped facilities, from region down to barangay."
      />

      <div className="relative z-10 mx-auto -mt-10 max-w-7xl px-4 pb-24 sm:px-6">
        <Reveal>
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white p-3 shadow-lift ring-1 ring-stone-200/70">
            <span className="flex items-center gap-2 pl-2 pr-1 text-sm font-semibold text-ink">
              <MapPin className="size-4 text-coral-500" aria-hidden /> Area
            </span>
            <AreaPicker scope="public" value={areaCode} onChange={setAreaCode} maxLevel="municipality" nationalLabel="All regions (Philippines)" />
            <InfoTip className="ml-auto mr-1" label="About these figures">
              Published datasets only. Population uses the latest census available for each area.
            </InfoTip>
          </div>
        </Reveal>

        <div className="mt-6 space-y-6">
          {error ? <Alert tone="danger">{error.message}</Alert> : null}
          {isLoading && !data ? <LoadingBlock /> : null}
          {!childLevel && area ? (
            <Alert tone="info">Barangays are the smallest unit. Choose a city or municipality to compare its barangays.</Alert>
          ) : null}

          {data ? (
            <div className={isValidating ? 'is-refreshing space-y-6' : 'space-y-6'}>
              <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    label: 'Population',
                    value: data.summary.population,
                    format: formatCompact,
                    icon: <Users />,
                    accent: 'sun' as const,
                    sub: `${formatNumber(data.summary.areasWithPopulation)} of ${formatNumber(data.summary.areas)} areas with census`,
                  },
                  { label: 'Facilities', value: data.summary.facilities, format: formatCompact, icon: <MapPinned />, accent: 'coral' as const },
                  {
                    label: 'Per 10,000 people',
                    value: data.summary.facilitiesPer10k,
                    format: (n: number) => formatNumber(n, 2),
                    icon: <Gauge />,
                    accent: 'ocean' as const,
                  },
                  { label: 'Land area', value: data.summary.areaKm2, format: (n: number) => `${formatCompact(n)} km²`, icon: <MapIcon />, accent: 'leaf' as const },
                ].map((s, i) => (
                  <Reveal key={s.label} delay={i * 80}>
                    <StatTile label={s.label} value={s.value} format={s.format} icon={s.icon} accent={s.accent} sub={s.sub} className="h-full" />
                  </Reveal>
                ))}
              </section>

              {rows.length === 0 ? (
                <EmptyState title="No areas to compare" className="rounded-2xl border border-stone-200 bg-white">
                  Boundaries for this level have not been loaded yet.
                </EmptyState>
              ) : (
                <div className="grid gap-5 lg:grid-cols-2">
                  <Reveal variant="up">
                    <ChartFrame
                      title={`Per 10,000 people by ${LEVEL_LABEL[childLevel!].toLowerCase()}`}
                      subtitle={rows.length > 25 ? 'Top 25 shown · table lists all' : undefined}
                      table={
                        <DataTable
                          rows={rows}
                          rowKey={(r) => r.psgcCode}
                          maxHeight={420}
                          initialSort={{ key: 'per10k', dir: 'desc' }}
                          columns={[
                            { key: 'name', header: LEVEL_LABEL[childLevel!], sortValue: (r) => r.name },
                            { key: 'population', header: 'Population', align: 'right', sortValue: (r) => r.population, render: (r) => formatNumber(r.population) },
                            { key: 'facilities', header: 'Facilities', align: 'right', sortValue: (r) => r.facilities, render: (r) => formatNumber(r.facilities) },
                            { key: 'per10k', header: 'Per 10,000', align: 'right', sortValue: (r) => r.facilitiesPer10k, render: (r) => formatNumber(r.facilitiesPer10k, 2) },
                            { key: 'density', header: 'People / km²', align: 'right', sortValue: (r) => r.density, render: (r) => formatNumber(r.density) },
                          ]}
                        />
                      }
                    >
                      {ranked.length ? (
                        <BarListChart data={ranked} valueLabel="Per 10,000 people" format={(v) => formatNumber(v, 1)} />
                      ) : (
                        <p className="text-sm text-stone-500">No population data for these areas yet.</p>
                      )}
                    </ChartFrame>
                  </Reveal>
                  <Reveal variant="up" delay={120}>
                    <ChartFrame
                      title={`Facilities by type · ${area ? area.name : 'Philippines'}`}
                      table={
                        <DataTable
                          rows={categoryData}
                          rowKey={(r) => r.label}
                          columns={[
                            { key: 'label', header: 'Type' },
                            { key: 'value', header: 'Facilities', align: 'right', render: (r) => formatNumber(r.value) },
                          ]}
                        />
                      }
                    >
                      {categoryData.length ? (
                        <BarListChart data={categoryData} valueLabel="Facilities" />
                      ) : (
                        <p className="text-sm text-stone-500">No published facilities in this area.</p>
                      )}
                    </ChartFrame>
                  </Reveal>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
