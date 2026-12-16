'use client';

import { AlertTriangle, CircleCheck, CircleDot, Gauge, SlidersHorizontal, Target } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { AreaPicker } from '@/components/area-picker';
import { BarListChart } from '@/components/charts/bar-list-chart';
import { ChartFrame } from '@/components/charts/chart-frame';
import { CategoryChecklist } from '@/components/category-select';
import { NeedBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { AnalysisProgress } from '@/components/ui/analysis-progress';
import { Alert, EmptyState, LoadingBlock } from '@/components/ui/feedback';
import { Field, Slider } from '@/components/ui/field';
import { InfoTip } from '@/components/ui/info-tip';
import { PageHeader } from '@/components/ui/page-header';
import { StatTile } from '@/components/ui/stat-tile';
import { qs, useApi } from '@/lib/api';
import { formatNumber, formatPercent, formatRadius } from '@/lib/format';
import { useCategories } from '@/lib/hooks';
import type { BarangayGap, BoundaryProps, FeatureCollection, GapResult } from '@/lib/types';
import { SaveReportButton } from './save-report-button';

const GapsMap = dynamic(() => import('./gaps-map'), { ssr: false, loading: () => <LoadingBlock className="h-[460px]" /> });

interface Weights {
  distance: number;
  supply: number;
  population: number;
}

/** Two decimals so a distance just beyond the radius never reads as equal to it. */
const km = (m: number) => `${(m / 1000).toFixed(2)}\u00a0km`;

/** Plain-language reasons behind a barangay's score. */
function reasons(row: BarangayGap, names: Map<string, string>): string[] {
  const out: string[] = [];
  if (row.population === null) out.push('No census population: scored on distance only');
  for (const d of row.categories) {
    const name = names.get(d.code) ?? d.code;
    if (d.distanceM === null) out.push(`No ${name.toLowerCase()} found`);
    else if (!d.withinRadius) out.push(`${name} ${km(d.distanceM)} away (radius ${formatRadius(d.radiusM)})`);
    if (d.supplyIndex !== null && d.supplyIndex < 1) out.push(`${name} supply at ${formatPercent(d.supplyIndex, 0)} of threshold`);
  }
  return out;
}

export function GapsView() {
  const params = useSearchParams();
  const { categories, groups } = useCategories();
  const { data: settings } = useApi<{ data: { key: string; value: unknown }[] }>('/settings');
  const [areaCode, setAreaCode] = useState(params.get('area') ?? '');
  const [selectedCats, setSelectedCats] = useState<string[] | null>(null);
  const [weights, setWeights] = useState<Weights | null>(null);
  const [applied, setApplied] = useState<{ cats: string[]; weights: Weights } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [showControls, setShowControls] = useState(false);

  // Defaults from the analysis settings.
  useEffect(() => {
    if (!settings || applied) return;
    const get = (k: string) => settings.data.find((s) => s.key === k)?.value;
    const cats = (get('analysis.essential_categories') as string[] | undefined) ?? ['health_center', 'school'];
    const w = (get('analysis.gap_weights') as Weights | undefined) ?? { distance: 0.45, supply: 0.35, population: 0.2 };
    setSelectedCats(cats);
    setWeights(w);
    setApplied({ cats, weights: w });
  }, [settings, applied]);

  const ready = Boolean(areaCode && applied?.cats.length);
  const { data, error, isValidating } = useApi<{ data: GapResult }>(
    ready
      ? `/gaps${qs({ area: areaCode, categories: applied!.cats, wDistance: applied!.weights.distance, wSupply: applied!.weights.supply, wPopulation: applied!.weights.population })}`
      : null,
  );
  const { data: boundaries } = useApi<FeatureCollection<BoundaryProps>>(areaCode ? `/boundaries/geojson${qs({ level: 'barangay', parent: areaCode })}` : null);

  // Results of a previously chosen area stay in SWR while the new one loads: show only the area that is selected.
  const g = data?.data && data.data.area.psgcCode === areaCode ? data.data : undefined;
  const names = useMemo(() => new Map(categories.map((c) => [c.code, c.name])), [categories]);
  const perCategory = useMemo(
    () => (g?.summary.perCategory ?? []).map((p) => ({ label: p.name, value: (p.shareBeyondRadius ?? 0) * 100 })).sort((a, b) => b.value - a.value),
    [g],
  );
  const dirty = applied && (JSON.stringify(applied.cats) !== JSON.stringify(selectedCats) || JSON.stringify(applied.weights) !== JSON.stringify(weights));

  return (
    <div>
      <PageHeader
        title="Gap analysis"
        description={
          <>
            Barangays ranked by the Underserved Index.
            <InfoTip label="About the index">
              Combines distance to essential facilities, supply relative to population (2SFCA against planning thresholds) and population size.
            </InfoTip>
          </>
        }
        icon={<Target />}
        actions={
          <>
            <Button variant={showControls ? 'primary' : 'secondary'} icon={<SlidersHorizontal className="size-4" />} onClick={() => setShowControls((s) => !s)}>
              Weights
            </Button>
            {g ? <SaveReportButton body={{ type: 'gap_analysis', area: areaCode, categories: applied?.cats }} /> : null}
          </>
        }
      />
      <Card className="mb-5 p-4">
        <Field label="Area" group>
          <AreaPicker value={areaCode} onChange={setAreaCode} nationalLabel="Select a region" />
        </Field>
      </Card>

      {showControls && selectedCats && weights ? (
        <Card className="mb-5 animate-fade-in">
          <CardHeader
            title="Categories and weights"
            subtitle="This view only · defaults live in Settings"
            actions={
              <Button size="sm" disabled={!dirty || !selectedCats.length} onClick={() => setApplied({ cats: selectedCats, weights })}>
                Apply
              </Button>
            }
          />
          <CardBody className="space-y-5">
            <CategoryChecklist categories={categories} groups={groups} value={selectedCats} onChange={setSelectedCats} />
            <div className="grid gap-4 sm:grid-cols-3">
              {(['distance', 'supply', 'population'] as const).map((k) => (
                <Field key={k} label={`${k === 'distance' ? 'Distance' : k === 'supply' ? 'Supply vs threshold' : 'Population size'} weight: ${weights[k].toFixed(2)}`}>
                  <Slider min={0} max={1} step={0.05} value={weights[k]} onChange={(e) => setWeights({ ...weights, [k]: Number(e.target.value) })} />
                </Field>
              ))}
            </div>
          </CardBody>
        </Card>
      ) : null}

      {!areaCode ? (
        <Card>
          <EmptyState icon={<Target />} title="Choose an area to rank its barangays" />
        </Card>
      ) : null}
      {error && !isValidating ? <Alert tone="danger">{error.message}</Alert> : null}
      {ready && isValidating && !g ? (
        <AnalysisProgress
          title="Scoring the barangays of this area…"
          detail={`${applied!.cats.length} ${applied!.cats.length === 1 ? 'category' : 'categories'}: distance to the nearest facility, supply per person and population size.`}
          slowHint="Still working. A whole region takes the longest; a province or a city gives a faster answer."
        />
      ) : null}

      {g ? (
        <div className={isValidating ? 'is-refreshing space-y-5' : 'space-y-5'}>
          <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <StatTile label="High need" value={g.summary.counts.high} sub={`${formatNumber(g.summary.population.high)} people`} icon={<AlertTriangle />} accent="coral" />
            <StatTile label="Moderate need" value={g.summary.counts.moderate} sub={`${formatNumber(g.summary.population.moderate)} people`} icon={<CircleDot />} accent="sun" />
            <StatTile label="Low need" value={g.summary.counts.low} sub={`${formatNumber(g.summary.population.low)} people`} icon={<CircleCheck />} accent="leaf" />
            <StatTile
              label="Average index"
              value={g.summary.meanIndex}
              format={(n) => formatNumber(n, 2)}
              sub={`High ≥ ${g.thresholds.high} · Moderate ≥ ${g.thresholds.moderate}`}
              icon={<Gauge />}
              accent="ube"
            />
          </section>

          <div className="grid items-start gap-5 xl:grid-cols-[1.6fr_1fr]">
            <Card className="overflow-hidden">
              <CardHeader
                title={`Need by barangay · ${g.area.name}`}
                subtitle={
                  g.categories.length > 3 ? (
                    <>
                      {g.categories.length} types of service
                      <InfoTip label="Which services">{g.categories.map((c) => c.name).join(', ')}</InfoTip>
                    </>
                  ) : (
                    g.categories.map((c) => c.name).join(', ')
                  )
                }
              />
              <GapsMap boundaries={boundaries} rows={g.rows} selected={selected} onSelect={setSelected} />
            </Card>
            <ChartFrame
              title="Beyond the service radius"
              subtitle="Share of barangays, by category"
              table={
                <DataTable
                  rows={g.summary.perCategory}
                  rowKey={(p) => p.code}
                  columns={[
                    { key: 'name', header: 'Category' },
                    { key: 'n', header: 'Barangays beyond', align: 'right', render: (p) => formatNumber(p.barangaysBeyondRadius) },
                    { key: 's', header: 'Share', align: 'right', render: (p) => formatPercent(p.shareBeyondRadius) },
                  ]}
                />
              }
            >
              <BarListChart data={perCategory} valueLabel="Share beyond radius" format={(v) => `${v.toFixed(0)}%`} showValues />
            </ChartFrame>
          </div>

          {g.byMunicipality.length ? (
            <Card className="overflow-hidden">
              <CardHeader title="By city / municipality" subtitle="Average index of their barangays" />
              <DataTable
                rows={g.byMunicipality}
                rowKey={(m) => m.name}
                maxHeight={320}
                columns={[
                  { key: 'name', header: 'City / municipality', sortValue: (m) => m.name },
                  { key: 'barangays', header: 'Barangays', align: 'right', sortValue: (m) => m.barangays },
                  { key: 'high', header: 'High need', align: 'right', sortValue: (m) => m.high },
                  { key: 'meanIndex', header: 'Average index', align: 'right', sortValue: (m) => m.meanIndex, render: (m) => formatNumber(m.meanIndex, 3) },
                ]}
              />
            </Card>
          ) : null}

          <Card className="overflow-hidden">
            <CardHeader
              title={
                <>
                  Ranked barangays
                  <InfoTip label="Reading the scores">The index and its three scores go from 0 (best) to 1 (worst).</InfoTip>
                </>
              }
              subtitle="Highest index first"
            />
            <DataTable
              rows={g.rows}
              rowKey={(r) => r.psgcCode}
              highlightKey={selected}
              onRowClick={(r) => setSelected(r.psgcCode)}
              maxHeight={560}
              columns={[
                { key: 'rank', header: '#', align: 'right', sortValue: (r) => r.rank },
                {
                  key: 'name',
                  header: 'Barangay',
                  opens: true,
                  className: 'min-w-36',
                  sortValue: (r) => r.name,
                  render: (r) => (
                    <>
                      <span className="block font-medium">{r.name}</span>
                      <span className="block text-xs text-stone-500">{r.municipalityName}</span>
                    </>
                  ),
                },
                { key: 'pop', header: 'Population', align: 'right', sortValue: (r) => r.population, render: (r) => formatNumber(r.population) },
                { key: 'index', header: 'Index', align: 'right', sortValue: (r) => r.index, render: (r) => formatNumber(r.index, 3) },
                { key: 'need', header: 'Need', render: (r) => <NeedBadge need={r.needClass} /> },
                { key: 'd', header: 'Distance score', align: 'right', sortValue: (r) => r.distanceScore, render: (r) => formatNumber(r.distanceScore, 2) },
                { key: 's', header: 'Supply score', align: 'right', sortValue: (r) => r.supplyScore, render: (r) => formatNumber(r.supplyScore, 2) },
                { key: 'p', header: 'Population score', align: 'right', sortValue: (r) => r.populationScore, render: (r) => formatNumber(r.populationScore, 2) },
                {
                  key: 'why',
                  header: 'Main reasons',
                  render: (r) => {
                    const list = reasons(r, names);
                    return list.length ? (
                      <ul className="min-w-72 text-xs text-stone-600">
                        {list.slice(0, 2).map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                        {list.length > 2 ? <li className="text-stone-400">+{list.length - 2} more</li> : null}
                      </ul>
                    ) : (
                      <span className="text-xs text-stone-500">All within radius and threshold</span>
                    )
                  },
                },
              ]}
            />
          </Card>
        </div>
      ) : null}
    </div>
  );
}
