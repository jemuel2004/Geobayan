'use client';

import { Building2, Gauge, LayoutGrid, Map as MapIcon, MapPinned, Table2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { AreaPicker } from '@/components/area-picker';
import { BarListChart } from '@/components/charts/bar-list-chart';
import { ChartFrame } from '@/components/charts/chart-frame';
import { CategorySelect } from '@/components/category-select';
import { Card, CardHeader } from '@/components/ui/card';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Alert, EmptyState, LoadingBlock } from '@/components/ui/feedback';
import { IconTile } from '@/components/ui/icon-tile';
import { InfoTip } from '@/components/ui/info-tip';
import { PageHeader } from '@/components/ui/page-header';
import { StatTile } from '@/components/ui/stat-tile';
import { qs, useApi } from '@/lib/api';
import { formatCompact, formatNumber, LEVEL_LABEL } from '@/lib/format';
import { useCategories } from '@/lib/hooks';
import type { AreaStatRow, AreaStatsSummary } from '@/lib/types';
import { useAreaScope } from './use-area-scope';

export function InfrastructureView() {
  const [areaCode, setAreaCode] = useState('');
  const [category, setCategory] = useState('');
  const { categories, groups } = useCategories();
  const { area, childLevel } = useAreaScope(areaCode);

  const { data, error, isLoading, isValidating } = useApi<{ data: AreaStatRow[]; summary: AreaStatsSummary }>(
    childLevel ? `/analytics/distribution${qs({ level: childLevel, parent: areaCode || undefined, categories: category || undefined })}` : null,
  );
  const rows = useMemo(() => data?.data ?? [], [data]);
  const groupOf = useMemo(() => new Map(categories.map((c) => [c.code, c.groupCode])), [categories]);

  const withGroups = useMemo(
    () =>
      rows.map((r) => {
        const byGroup: Record<string, number> = {};
        for (const [code, n] of Object.entries(r.byCategory)) {
          const g = groupOf.get(code) ?? 'other';
          byGroup[g] = (byGroup[g] ?? 0) + n;
        }
        return { ...r, byGroup, per100km2: r.areaKm2 ? (r.facilities / r.areaKm2) * 100 : null };
      }),
    [rows, groupOf],
  );
  const topCount = useMemo(() => [...rows].sort((a, b) => b.facilities - a.facilities).slice(0, 20).map((r) => ({ label: r.name, value: r.facilities })), [rows]);
  const topPer10k = useMemo(
    () =>
      rows
        .filter((r) => r.facilitiesPer10k !== null)
        .sort((a, b) => b.facilitiesPer10k! - a.facilitiesPer10k!)
        .slice(0, 20)
        .map((r) => ({ label: r.name, value: r.facilitiesPer10k! })),
    [rows],
  );

  const levelLabel = childLevel ? LEVEL_LABEL[childLevel] : 'Area';
  const columns: Column<(typeof withGroups)[number]>[] = [
    { key: 'name', header: levelLabel, sortValue: (r) => r.name, render: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'population', header: 'Population', align: 'right', sortValue: (r) => r.population, render: (r) => formatNumber(r.population) },
    { key: 'facilities', header: 'Facilities', align: 'right', sortValue: (r) => r.facilities, render: (r) => formatNumber(r.facilities) },
    { key: 'per10k', header: 'Per 10k people', align: 'right', sortValue: (r) => r.facilitiesPer10k, render: (r) => formatNumber(r.facilitiesPer10k, 2) },
    { key: 'per100', header: 'Per 100 km²', align: 'right', sortValue: (r) => r.per100km2, render: (r) => formatNumber(r.per100km2, 1) },
    ...(category
      ? []
      : groups.map((g) => ({
          key: `g:${g.code}`,
          header: g.name.split(' ')[0]!,
          align: 'right' as const,
          sortValue: (r: (typeof withGroups)[number]) => r.byGroup[g.code] ?? 0,
          render: (r: (typeof withGroups)[number]) => formatNumber(r.byGroup[g.code] ?? 0),
        }))),
  ];

  return (
    <div>
      <PageHeader
        title="Infrastructure"
        description={
          <span className="inline-flex items-center gap-1.5">
            Facility counts, density and service mix by area.
            <InfoTip label="What is counted">Counts include operational facilities and those with unknown status.</InfoTip>
          </span>
        }
        icon={<Building2 />}
        accent="ocean"
      />
      <Card className="mb-5 flex flex-wrap items-center gap-2 p-3.5">
        <AreaPicker value={areaCode} onChange={setAreaCode} nationalLabel="All regions" />
        <CategorySelect categories={categories} groups={groups} value={category} onChange={setCategory} placeholder="All categories" allowEmpty className="w-60" />
      </Card>
      {error ? <Alert tone="danger">{error.message}</Alert> : null}
      {!childLevel && area ? <Alert tone="info">Barangays are the smallest unit. Pick a city or municipality to compare its barangays.</Alert> : null}
      {isLoading && !data ? <LoadingBlock /> : null}
      {data ? (
        <div className={isValidating ? 'is-refreshing space-y-5' : 'space-y-5'}>
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatTile label={`${levelLabel} areas`} value={data.summary.areas} sub={area ? `in ${area.name}` : 'nationwide'} icon={<MapIcon />} accent="ocean" />
            <StatTile label="Facilities" value={data.summary.facilities} format={formatCompact} icon={<MapPinned />} accent="coral" />
            <StatTile label="Per 10,000 people" value={data.summary.facilitiesPer10k} format={(n) => formatNumber(n, 2)} icon={<Gauge />} accent="leaf" />
            <StatTile
              label="Per 100 km²"
              value={data.summary.areaKm2 ? (data.summary.facilities / data.summary.areaKm2) * 100 : null}
              format={(n) => formatNumber(n, 1)}
              icon={<LayoutGrid />}
              accent="ube"
            />
          </section>
          {rows.length === 0 ? (
            <EmptyState title="No areas found" className="rounded-2xl border border-stone-200 bg-white">
              Load boundaries for this level to compare areas.
            </EmptyState>
          ) : (
            <>
              <div className="grid items-start gap-5 xl:grid-cols-2">
                <ChartFrame title={`Facilities by ${levelLabel.toLowerCase()}`} subtitle={rows.length > 20 ? 'Top 20 · all in the table below' : undefined}>
                  <BarListChart data={topCount} valueLabel="Facilities" />
                </ChartFrame>
                <ChartFrame title="Per 10,000 people" subtitle="Areas without census data are left out">
                  {topPer10k.length ? <BarListChart data={topPer10k} valueLabel="Per 10,000 people" format={(v) => formatNumber(v, 2)} /> : <p className="text-sm text-stone-500">No census population for these areas.</p>}
                </ChartFrame>
              </div>
              <Card className="overflow-hidden">
                <CardHeader title="Distribution" icon={<IconTile icon={<Table2 />} accent="ocean" size="sm" />} />
                <DataTable rows={withGroups} rowKey={(r) => r.psgcCode} columns={columns} initialSort={{ key: 'facilities', dir: 'desc' }} maxHeight={560} />
              </Card>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
