'use client';

import { Gauge, MapPinned, TrendingUp, Users } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useMemo, useState } from 'react';
import { AreaPicker } from '@/components/area-picker';
import { BarListChart } from '@/components/charts/bar-list-chart';
import { ChartFrame } from '@/components/charts/chart-frame';
import { ScatterPlot } from '@/components/charts/scatter-plot';
import type { AreaMetric } from '@/components/map/area-facility-map';
import { Card, CardHeader } from '@/components/ui/card';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Alert, EmptyState, LoadingBlock } from '@/components/ui/feedback';
import { InfoTip } from '@/components/ui/info-tip';
import { PageHeader } from '@/components/ui/page-header';
import { Segmented } from '@/components/ui/segmented';
import { StatTile } from '@/components/ui/stat-tile';
import { qs, useApi } from '@/lib/api';
import { formatCompact, formatNumber, LEVEL_LABEL } from '@/lib/format';
import type { AreaStatRow, AreaStatsSummary, BoundaryProps, FeatureCollection } from '@/lib/types';
import { useAreaScope } from './use-area-scope';

const AreaChoroplethMap = dynamic(() => import('@/components/map/area-choropleth-map'), { ssr: false, loading: () => <LoadingBlock className="h-[420px]" /> });

interface PopulationResponse {
  data: AreaStatRow[];
  summary: AreaStatsSummary;
  thresholds: { code: string; name: string; populationPerFacility: number }[];
}

export function PopulationView() {
  const [areaCode, setAreaCode] = useState('');
  const [metric, setMetric] = useState<AreaMetric>('density');
  const [selected, setSelected] = useState<string | null>(null);
  const { area, childLevel } = useAreaScope(areaCode);

  const { data, error, isLoading, isValidating } = useApi<PopulationResponse>(
    childLevel ? `/population${qs({ level: childLevel, parent: areaCode || undefined })}` : null,
  );
  const canMap = childLevel && (childLevel === 'region' || childLevel === 'province' || areaCode);
  const { data: boundaries } = useApi<FeatureCollection<BoundaryProps>>(
    canMap ? `/boundaries/geojson${qs({ level: childLevel!, parent: areaCode || undefined })}` : null,
  );

  const rows = useMemo(() => data?.data ?? [], [data]);
  const thresholds = data?.thresholds ?? [];
  const scatter = useMemo(() => rows.filter((r) => r.population !== null).map((r) => ({ label: r.name, x: r.population!, y: r.facilities })), [rows]);
  const shortfall = useMemo(
    () =>
      rows
        .map((r) => ({ label: r.name, value: r.needs.reduce((s, n) => s + (n.shortfall ?? 0), 0) }))
        .filter((r) => r.value > 0)
        .sort((a, b) => b.value - a.value)
        .slice(0, 20),
    [rows],
  );
  const levelLabel = childLevel ? LEVEL_LABEL[childLevel] : 'Area';

  const columns: Column<AreaStatRow>[] = [
    { key: 'name', header: levelLabel, sortValue: (r) => r.name, render: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'pop', header: 'Population', align: 'right', sortValue: (r) => r.population, render: (r) => formatNumber(r.population) },
    { key: 'year', header: 'Census', align: 'right', sortValue: (r) => r.censusYear, render: (r) => (r.censusYear ? `${r.censusYear}${r.populationBasis === 'aggregated' ? '*' : ''}` : '—') },
    { key: 'density', header: 'People / km²', align: 'right', sortValue: (r) => r.density, render: (r) => formatNumber(r.density) },
    { key: 'fac', header: 'Facilities', align: 'right', sortValue: (r) => r.facilities, render: (r) => formatNumber(r.facilities) },
    { key: 'per10k', header: 'Per 10k', align: 'right', sortValue: (r) => r.facilitiesPer10k, render: (r) => formatNumber(r.facilitiesPer10k, 2) },
    { key: 'ppf', header: 'People per facility', align: 'right', sortValue: (r) => r.personsPerFacility, render: (r) => formatNumber(r.personsPerFacility) },
    ...thresholds.map((t) => ({
      key: `need:${t.code}`,
      header: `${t.name} (have / need)`,
      align: 'right' as const,
      sortValue: (r: AreaStatRow) => r.needs.find((n) => n.code === t.code)?.shortfall ?? null,
      render: (r: AreaStatRow) => {
        const n = r.needs.find((x) => x.code === t.code);
        if (!n || n.needed === null) return '—';
        return (
          <span className={n.shortfall ? 'font-semibold text-coral-700' : 'text-stone-700'}>
            {formatNumber(n.actual)} / {formatNumber(n.needed)}
          </span>
        );
      },
    })),
  ];

  return (
    <div>
      <PageHeader
        title="Population"
        description={
          <span className="inline-flex items-center gap-1.5">
            People compared with the services around them.
            <InfoTip label="About shortfalls">Shortfalls use the planning threshold (people per facility) set for each category in Settings.</InfoTip>
          </span>
        }
        icon={<Users />}
        accent="sun"
      />
      <Card className="mb-5 p-3.5">
        <AreaPicker value={areaCode} onChange={setAreaCode} nationalLabel="All regions" />
      </Card>
      {error ? <Alert tone="danger">{error.message}</Alert> : null}
      {!childLevel && area ? <Alert tone="info">Pick a city or municipality to compare its barangays.</Alert> : null}
      {isLoading && !data ? <LoadingBlock /> : null}
      {data ? (
        <div className={isValidating ? 'is-refreshing space-y-5' : 'space-y-5'}>
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatTile
              label="Population"
              value={data.summary.population}
              format={formatCompact}
              sub={`${formatNumber(data.summary.areasWithPopulation)} of ${formatNumber(data.summary.areas)} areas with census`}
              icon={<Users />}
              accent="sun"
            />
            <StatTile label="Facilities" value={data.summary.facilities} format={formatCompact} icon={<MapPinned />} accent="coral" />
            <StatTile label="Per 10,000 people" value={data.summary.facilitiesPer10k} format={(n) => formatNumber(n, 2)} icon={<Gauge />} accent="ocean" />
            <StatTile
              label="Facilities still needed"
              value={data.summary.totalShortfall}
              sub={thresholds.length ? thresholds.map((t) => t.name).join(', ') : 'No thresholds set'}
              icon={<TrendingUp />}
              accent="ube"
            />
          </section>
          {rows.length === 0 ? (
            <EmptyState title="No areas to compare" className="rounded-2xl border border-stone-200 bg-white" />
          ) : (
            <>
              <div className="grid items-start gap-5 xl:grid-cols-2">
                <Card className="overflow-hidden">
                  <CardHeader
                    title={`${levelLabel} map`}
                    actions={
                      <Segmented
                        ariaLabel="Map metric"
                        value={metric}
                        onChange={setMetric}
                        options={[
                          { value: 'density', label: 'Density' },
                          { value: 'per10k', label: 'Per 10k' },
                          { value: 'population', label: 'Population' },
                        ]}
                      />
                    }
                  />
                  {boundaries ? <AreaChoroplethMap boundaries={boundaries} metric={metric} selected={selected} onSelect={setSelected} /> : <LoadingBlock className="h-[420px]" />}
                </Card>
                <ChartFrame
                  title={
                    <span className="inline-flex items-center gap-1.5">
                      Population and facilities
                      <InfoTip label="Reading the chart">Each dot is an area. Areas below the trend may be under-served.</InfoTip>
                    </span>
                  }
                  table={
                    <DataTable
                      rows={scatter}
                      rowKey={(d) => d.label}
                      maxHeight={360}
                      columns={[
                        { key: 'label', header: levelLabel, sortValue: (d) => d.label },
                        { key: 'x', header: 'Population', align: 'right', sortValue: (d) => d.x, render: (d) => formatNumber(d.x) },
                        { key: 'y', header: 'Facilities', align: 'right', sortValue: (d) => d.y, render: (d) => formatNumber(d.y) },
                      ]}
                    />
                  }
                >
                  {scatter.length ? <ScatterPlot data={scatter} xLabel="Population" yLabel="Facilities" height={388} /> : <p className="text-sm text-stone-500">No census population for these areas.</p>}
                </ChartFrame>
              </div>
              {shortfall.length ? (
                <ChartFrame title="Largest shortfalls" subtitle="Extra facilities needed to meet the thresholds">
                  <BarListChart data={shortfall} valueLabel="Facilities needed" />
                </ChartFrame>
              ) : null}
              <Card className="overflow-hidden">
                <CardHeader title="Population and infrastructure" subtitle="* census figure aggregated from barangays" />
                <DataTable rows={rows} rowKey={(r) => r.psgcCode} columns={columns} highlightKey={selected} onRowClick={(r) => setSelected(r.psgcCode)} initialSort={{ key: 'pop', dir: 'desc' }} maxHeight={560} />
              </Card>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
