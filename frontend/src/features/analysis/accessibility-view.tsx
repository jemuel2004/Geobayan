'use client';

import { CircleCheck, CircleX, Info, Map as MapIcon, MapPinOff, Radar, Route, Users } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { AreaPicker } from '@/components/area-picker';
import { BarListChart } from '@/components/charts/bar-list-chart';
import { ChartFrame } from '@/components/charts/chart-frame';
import { CategorySelect } from '@/components/category-select';
import { Card, CardHeader } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { AnalysisProgress } from '@/components/ui/analysis-progress';
import { Alert, EmptyState, LoadingBlock } from '@/components/ui/feedback';
import { Checkbox, Field, Input } from '@/components/ui/field';
import { InfoTip } from '@/components/ui/info-tip';
import { PageHeader } from '@/components/ui/page-header';
import { StatTile } from '@/components/ui/stat-tile';
import { qs, useApi } from '@/lib/api';
import { formatDistance, formatNumber, formatPercent } from '@/lib/format';
import { useCategories, useDebounced, usePublicConfig } from '@/lib/hooks';
import type { BoundaryProps, CoverageResult, FeatureCollection } from '@/lib/types';
import { bandColor, NONE_BAND } from './bands';
import { SaveReportButton } from './save-report-button';

const AccessibilityMap = dynamic(() => import('./accessibility-map'), { ssr: false, loading: () => <LoadingBlock className="h-[480px]" /> });

export function AccessibilityView() {
  const params = useSearchParams();
  const { categories, groups } = useCategories();
  const { data: cfg } = usePublicConfig();
  const [areaCode, setAreaCode] = useState(params.get('area') ?? '');
  const [category, setCategory] = useState(params.get('category') ?? '');
  const [radiusInput, setRadiusInput] = useState('');
  const [showServiceAreas, setShowServiceAreas] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const radius = useDebounced(radiusInput, 600);

  useEffect(() => {
    if (!category && categories.length) setCategory(categories.find((c) => c.code === 'health_center')?.code ?? categories[0]!.code);
  }, [categories, category]);
  const cat = categories.find((c) => c.code === category);
  const radiusParam = radius && Number(radius) >= 50 ? Number(radius) : undefined;

  const ready = Boolean(areaCode && category);
  const { data, error, isValidating } = useApi<{ data: CoverageResult }>(
    ready ? `/accessibility${qs({ area: areaCode, category, radius: radiusParam })}` : null,
  );
  const { data: boundaries } = useApi<FeatureCollection<BoundaryProps>>(areaCode ? `/boundaries/geojson${qs({ level: 'barangay', parent: areaCode })}` : null);
  const { data: serviceAreas } = useApi<FeatureCollection>(
    ready && showServiceAreas ? `/accessibility/service-areas${qs({ area: areaCode, category, radius: radiusParam })}` : null,
  );

  // A previous area's or category's result stays in SWR while the new one loads: show only the current choice.
  const c = data?.data && data.data.area.psgcCode === areaCode && data.data.category.code === category ? data.data : undefined;
  const bandData = useMemo(
    () => (c?.bands ?? []).map((b) => ({ label: b.label, value: b.population, color: b.key === 'none' ? NONE_BAND.color : bandColor(b.key) })),
    [c],
  );
  const rows = useMemo(() => [...(c?.rows ?? [])].sort((a, b) => (b.distanceM ?? Infinity) - (a.distanceM ?? Infinity)), [c]);

  return (
    <div>
      <PageHeader
        title="Accessibility"
        description="Distance to the nearest facility, and who lives within reach."
        icon={<Radar />}
        actions={c ? <SaveReportButton body={{ type: 'accessibility', area: areaCode, category, radius: c.radiusM }} /> : null}
      />
      <Card className="mb-5 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Area">
            <AreaPicker value={areaCode} onChange={setAreaCode} nationalLabel="Select a region" />
          </Field>
          <Field label="Facility type">
            <CategorySelect categories={categories} groups={groups} value={category} onChange={setCategory} className="w-60" />
          </Field>
          <Field label="Radius (m)">
            <Input type="number" min={50} step={50} value={radiusInput} onChange={(e) => setRadiusInput(e.target.value)} placeholder={cat ? String(cat.serviceRadiusM) : ''} className="w-36" />
          </Field>
          <Checkbox label="Show service areas" checked={showServiceAreas} onChange={(e) => setShowServiceAreas(e.target.checked)} className="pb-2" />
        </div>
      </Card>

      {!areaCode ? (
        <Card>
          <EmptyState icon={<Radar />} title="Choose an area to analyze">
            Every barangay inside it is measured against the nearest facility.
          </EmptyState>
        </Card>
      ) : null}
      {error && !isValidating ? <Alert tone="danger">{error.message}</Alert> : null}
      {ready && isValidating && !c ? (
        <AnalysisProgress
          title={`Measuring the distance to the nearest ${cat ? cat.name.toLowerCase() : 'facility'}…`}
          detail="For every barangay in this area, and who lives within the service radius."
          slowHint="Still working. A whole region takes the longest; a province or a city gives a faster answer."
        />
      ) : null}

      {c ? (
        <div className={isValidating ? 'is-refreshing space-y-5' : 'space-y-5'}>
          <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <StatTile
              label={`People within ${formatDistance(c.radiusM)}`}
              value={c.summary.populationCoverage}
              format={(n) => formatPercent(n)}
              sub={`${formatNumber(c.summary.populationCovered)} of ${formatNumber(c.summary.population)}`}
              icon={<Users />}
            />
            <StatTile
              label="Barangays covered"
              value={c.summary.barangaysCovered}
              sub={`of ${formatNumber(c.summary.barangays)} · ${formatPercent(c.summary.barangayCoverage, 0)}`}
              icon={<MapIcon />}
            />
            <StatTile label="Average distance" value={c.summary.meanDistanceM} format={formatDistance} sub="Population-weighted" icon={<Route />} accent="sun" />
            <StatTile
              label="Farthest barangay"
              value={c.summary.maxDistanceM}
              format={formatDistance}
              sub={`${formatNumber(c.summary.barangaysWithoutFacilityInside)} have none inside`}
              icon={<MapPinOff />}
            />
          </section>

          <div className="grid items-start gap-5 xl:grid-cols-[1.6fr_1fr]">
            <Card className="overflow-hidden">
              <CardHeader title={`${c.category.name} · ${c.area.name}`} subtitle="Click a barangay to highlight it" />
              <AccessibilityMap
                boundaries={boundaries}
                rows={c.rows}
                categoryCode={c.category.code}
                categoryName={c.category.name}
                groupCode={cat?.groupCode ?? ''}
                radiusM={c.radiusM}
                serviceAreas={serviceAreas}
                showServiceAreas={showServiceAreas}
                selected={selected}
                onSelect={setSelected}
                vectorTiles={cfg?.data.capabilities.vectorTiles ?? false}
                clusterBelowZoom={cfg?.data.capabilities.clusterBelowZoom ?? 11}
                dataVersion={cfg?.data.dataVersion ?? 0}
              />
            </Card>
            <ChartFrame
              title="People by distance"
              subtitle="To the nearest facility"
              table={
                <DataTable
                  rows={c.bands}
                  rowKey={(b) => b.key}
                  columns={[
                    { key: 'label', header: 'Distance' },
                    { key: 'barangays', header: 'Barangays', align: 'right', render: (b) => formatNumber(b.barangays) },
                    { key: 'population', header: 'People', align: 'right', render: (b) => formatNumber(b.population) },
                  ]}
                />
              }
            >
              <BarListChart data={bandData} valueLabel="People" labelWidth={120} showValues />
            </ChartFrame>
          </div>

          {c.byMunicipality.length ? (
            <Card className="overflow-hidden">
              <CardHeader title="By city / municipality" subtitle="Lowest coverage first" />
              <DataTable
                rows={c.byMunicipality}
                rowKey={(m) => m.psgcCode}
                maxHeight={360}
                columns={[
                  { key: 'name', header: 'City / municipality', sortValue: (m) => m.name },
                  { key: 'barangays', header: 'Barangays', align: 'right', sortValue: (m) => m.barangays, render: (m) => formatNumber(m.barangays) },
                  { key: 'cov', header: 'Population covered', align: 'right', sortValue: (m) => m.populationCoverage, render: (m) => formatPercent(m.populationCoverage) },
                  { key: 'mean', header: 'Average distance', align: 'right', sortValue: (m) => m.meanDistanceM, render: (m) => formatDistance(m.meanDistanceM) },
                  { key: 'max', header: 'Farthest', align: 'right', sortValue: (m) => m.maxDistanceM, render: (m) => formatDistance(m.maxDistanceM) },
                ]}
              />
            </Card>
          ) : null}

          <Card className="overflow-hidden">
            <CardHeader
              title={
                <span className="inline-flex items-center gap-1.5">
                  Barangays
                  <InfoTip label="About supply per 10k">Supply per 10k = facilities reachable per 10,000 people (2SFCA).</InfoTip>
                </span>
              }
              subtitle="Farthest first"
            />
            <DataTable
              rows={rows}
              rowKey={(r) => r.psgcCode}
              highlightKey={selected}
              onRowClick={(r) => setSelected(r.psgcCode)}
              maxHeight={520}
              columns={[
                { key: 'name', header: 'Barangay', sortValue: (r) => r.name, render: (r) => <span className="font-medium">{r.name}</span> },
                { key: 'mun', header: 'City / Mun.', sortValue: (r) => r.municipalityName, render: (r) => r.municipalityName ?? '—' },
                { key: 'pop', header: 'Population', align: 'right', sortValue: (r) => r.population, render: (r) => formatNumber(r.population) },
                { key: 'nearest', header: 'Nearest facility', render: (r) => r.nearestName ?? (r.nearestId ? 'Unnamed' : '—') },
                { key: 'dist', header: 'Distance', align: 'right', sortValue: (r) => r.distanceM ?? Infinity, render: (r) => formatDistance(r.distanceM) },
                {
                  key: 'within',
                  header: 'Within radius',
                  render: (r) =>
                    r.distanceM !== null && r.distanceM <= c.radiusM ? (
                      <span className="inline-flex items-center gap-1 font-medium text-leaf-700">
                        <CircleCheck className="size-4" aria-hidden /> Within
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-medium text-coral-700">
                        <CircleX className="size-4" aria-hidden /> Beyond
                      </span>
                    ),
                },
                { key: 'count', header: 'Reachable', align: 'right', sortValue: (r) => r.withinRadiusCount, render: (r) => formatNumber(r.withinRadiusCount) },
                { key: 'supply', header: 'Supply per 10k', align: 'right', sortValue: (r) => r.accessRatio ?? 0, render: (r) => formatNumber(r.accessRatio === null ? 0 : r.accessRatio * 10000, 2) },
              ]}
            />
          </Card>
          <p className="flex gap-2.5 rounded-2xl bg-sand-100/70 px-4 py-3 text-[13px] leading-relaxed text-stone-600 ring-1 ring-inset ring-sand-200">
            <Info className="mt-0.5 size-4 shrink-0 text-stone-400" aria-hidden />
            <span>
              <strong className="font-semibold text-stone-800">Method.</strong> {c.method}
            </span>
          </p>
        </div>
      ) : null}
    </div>
  );
}
