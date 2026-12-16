'use client';

import clsx from 'clsx';
import { ChevronRight, Download } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { RankedBars } from '@/components/charts/ranked-bars';
import { PageHero } from '@/components/layout/page-hero';
import { AREA_METRICS, type AreaMetric } from '@/components/map/area-metrics';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Alert } from '@/components/ui/feedback';
import { LoadProblem } from '@/components/ui/load-problem';
import { InfoTip } from '@/components/ui/info-tip';
import { SortButton, TextSelect } from '@/components/ui/list-controls';
import { Segmented } from '@/components/ui/segmented';
import { changeAddress } from '@/lib/address';
import { qs, useApi } from '@/lib/api';
import { countOf, formatNumber, formatPercent, placeName } from '@/lib/format';
import { useCategories } from '@/lib/hooks';
import type { AreaDetail, AreaStatRow, AreaStatsSummary, Category, Group, Level } from '@/lib/types';
import { saveAreas } from './area-csv';
import { SearchBox } from './search-box';
import { OtherPlacePicker, TypeComparison, type CountedPlace } from './type-comparison';

/** What can be ranked inside a place, the usual choice first. A barangay is ranked among its neighbors. */
const RANKED_IN: Record<Level | 'country', Level[]> = {
  country: ['region', 'province', 'municipality'],
  region: ['province', 'municipality'],
  province: ['municipality'],
  municipality: ['barangay'],
  barangay: ['barangay'],
};
const PLURAL: Record<Level, string> = { region: 'Regions', province: 'Provinces', municipality: 'Cities and municipalities', barangay: 'Barangays' };
const FIRST = 25;

/**
 * What is open is in the address: ?area=, the level that is ranked (?level=), the measure (?by=), the type of facility
 * that counts (?type=) and the place to compare with (?with=).
 */
const go = (change: Partial<Record<'area' | 'level' | 'by' | 'type' | 'with', string | null>>, replace = false) => changeAddress(change, replace);

export function StatisticsView() {
  const heading = useRef<HTMLHeadingElement>(null);
  const open = (code: string | null) => {
    go({ area: code, level: null, with: null });
    // What was pressed may be gone; the new heading tells where one is now.
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  return (
    <div>
      <PageHero title="Compare areas, side by side." description="Population and public services, from region down to barangay.">
        <SearchBox
          id="statistics-search"
          label="Find a region, province, city or barangay"
          placeholder="Region, province, city or barangay"
          placesOnly
          onPick={(hit) => hit.kind === 'area' && open(hit.area.psgcCode)}
          className="mt-7 max-w-lg"
        />
      </PageHero>
      {/* Which place is open is only known in the browser. */}
      <Suspense fallback={<Waiting />}>
        <Comparison heading={heading} onOpen={open} />
      </Suspense>
    </div>
  );
}

type Stats = { data: AreaStatRow[]; summary: AreaStatsSummary };

/** Everything the page shows about one place, all of it loaded. */
interface Shown {
  area: AreaDetail | null;
  level: Level;
  rows: AreaStatRow[];
  summary: AreaStatsSummary;
  regions: Stats;
}

function Comparison({ heading, onOpen }: { heading: RefObject<HTMLHeadingElement | null>; onOpen: (code: string | null) => void }) {
  const params = useSearchParams();
  const areaCode = params.get('area');
  const by = params.get('by');
  const metric: AreaMetric = by && by in AREA_METRICS ? (by as AreaMetric) : 'per10k';
  const { categories, groups } = useCategories(true);
  const type = categories.find((c) => c.code === params.get('type')) ?? null;

  // ---------------------------------------------------------------- the place
  const { data: areaData, error: areaError } = useApi<{ data: AreaDetail }>(areaCode ? `/public/boundaries/${encodeURIComponent(areaCode)}` : null);
  const area = areaCode && areaData?.data.psgcCode === areaCode ? areaData.data : null;
  const [unknownArea, setUnknownArea] = useState<string | null>(null);
  const missing = areaError?.status === 404 || areaError?.status === 400;
  useEffect(() => {
    if (areaCode && missing) {
      setUnknownArea(areaCode);
      go({ area: null, level: null, with: null }, true);
    } else if (areaCode) setUnknownArea(null);
  }, [areaCode, missing]);

  // ---------------------------------------------------------------- the areas in it
  const levels = RANKED_IN[area?.level ?? 'country'];
  const asked = params.get('level') as Level;
  const level = levels.includes(asked) ? asked : levels[0]!;
  const parent = area?.level === 'barangay' ? area.municipalityPsgc : areaCode;
  const { data: regions, error: regionsError } = useApi<Stats>('/public/statistics?level=region');
  const { data: ranked, error: rankedError, isLoading } = useApi<Stats>(areaCode && !area ? null : `/public/statistics${qs({ level, parent })}`);
  const error = (missing ? undefined : areaError) ?? regionsError ?? rankedError;

  // While another place loads, the one before stays on screen, complete.
  const ready = Boolean((!areaCode || area) && !isLoading && ranked && regions);
  const latest = useRef<Shown | null>(null);
  if (ready) latest.current = { area, level, rows: ranked!.data, summary: ranked!.summary, regions: regions! };
  const shown = latest.current;

  if (error && !ready) {
    return (
      <div className="mx-auto max-w-7xl px-4 pb-24 pt-8 sm:px-6">
        <LoadProblem error={error} />
      </div>
    );
  }
  if (!shown) return <Waiting />;
  return (
    <div className={clsx('mx-auto max-w-7xl px-4 pb-24 pt-4 transition-opacity duration-200 sm:px-6', !ready && 'opacity-55')} aria-busy={!ready}>
      {unknownArea ? (
        <Alert tone="info" className="mb-6">
          The link asked for an area with the code {unknownArea}, which is not in the data. This is the whole country.
        </Alert>
      ) : null}
      <PlaceFigures shown={shown} metric={metric} heading={heading} onOpen={onOpen} />
      <div className="mt-12 grid gap-x-16 gap-y-14 lg:grid-cols-2">
        <Ranking key={`${shown.area?.psgcCode} ${shown.level}`} shown={shown} metric={metric} type={type} categories={categories} groups={groups} onOpen={onOpen} />
        <Types shown={shown} type={type} withCode={params.get('with')} categories={categories} />
      </div>
    </div>
  );
}

const sum = (rows: AreaStatRow[]) => {
  const counts = new Map<string, number>();
  for (const r of rows) for (const [code, n] of Object.entries(r.byCategory)) counts.set(code, (counts.get(code) ?? 0) + n);
  return counts;
};
const detailed = (a: AreaDetail): CountedPlace => ({ name: placeName(a.name, a.level).name, population: a.population, counts: new Map(a.facilityCounts.map((c) => [c.categoryCode, c.count])) });
const larger = (a: AreaDetail | null) =>
  a
    ? [
        { code: a.regionPsgc, name: a.regionName, level: 'region' },
        { code: a.provincePsgc, name: a.provinceName, level: 'province' },
        { code: a.municipalityPsgc, name: a.municipalityName, level: 'municipality' },
      ].filter((p): p is { code: string; name: string; level: string } => Boolean(p.code && p.name && p.code !== a.psgcCode))
    : [];

/** The place itself: where it is, and four plain figures on hairlines, each with what it means. */
function PlaceFigures({ shown: { area, regions }, metric, heading, onOpen }: { shown: Shown; metric: AreaMetric; heading: RefObject<HTMLHeadingElement | null>; onOpen: (code: string | null) => void }) {
  const country = regions.summary;
  const people = area ? area.population : country.population;
  const facilities = area ? area.facilityCounts.reduce((n, c) => n + c.count, 0) : country.facilities;
  const km2 = area ? area.areaKm2 : country.areaKm2;
  const year = area ? area.censusYear : regions.data[0]?.censusYear;
  const rate = people ? (facilities / people) * 10_000 : null;
  const rates = regions.data.filter((r) => r.population).map((r) => (r.facilities / r.population!) * 10_000);
  const title = area ? placeName(area.name, area.level) : { name: 'Philippines', kind: '' };
  const figures = [
    { label: 'Population', value: formatNumber(people), note: [year ? `${year} census` : null, area && people ? `${formatPercent(people / country.population, people / country.population < 0.01 ? 2 : 1)} of the country` : null].filter(Boolean).join(', ') },
    { label: 'Facilities in service', value: formatNumber(facilities), note: people && facilities ? `one for every ${formatNumber(people / facilities)} people` : '' },
    {
      label: 'For every 10,000 people',
      value: formatNumber(rate, 1),
      note: area ? `${formatNumber((country.facilities / country.population) * 10_000, 1)} in the whole country` : `${formatNumber(Math.min(...rates), 1)} to ${formatNumber(Math.max(...rates), 1)} by region`,
    },
    { label: 'Land area', value: `${formatNumber(km2, (km2 ?? 0) < 10 ? 2 : 0)} km²`, note: people && km2 ? `${formatNumber(people / km2)} people per km²` : '' },
  ];
  return (
    <section aria-labelledby="place-heading">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <div className="min-w-0">
          {area ? (
            <nav aria-label="Larger areas" className="-ml-1 flex flex-wrap items-center text-sm text-stone-600">
              {[{ code: null, name: 'Philippines', level: '' }, ...larger(area)].map((p, i) => (
                <span key={p.code ?? 'ph'} className="inline-flex items-center">
                  {i ? <ChevronRight className="size-4 text-stone-400" aria-hidden /> : null}
                  <button type="button" onClick={() => onOpen(p.code)} className="rounded px-1 py-1 font-medium underline-offset-4 hover:text-ink hover:underline pointer-coarse:py-2">
                    {placeName(p.name, p.level).name}
                  </button>
                </span>
              ))}
            </nav>
          ) : null}
          <h2 id="place-heading" ref={heading} tabIndex={-1} className="scroll-mt-28 text-balance text-3xl font-semibold leading-tight text-ink outline-none sm:text-4xl sm:leading-tight">
            {title.name}
            {title.kind ? <span className="ml-3 font-sans text-base font-normal tracking-normal text-stone-500">{title.kind}</span> : null}
          </h2>
        </div>
        <p>
          <Link
            href={`/explore${qs({ area: area?.psgcCode, by: metric === 'per10k' ? null : metric })}`}
            className="inline-block py-2 text-[15px] font-semibold text-brand-700 underline-offset-4 hover:underline dark:text-sun-300"
          >
            See it on the map →
          </Link>
          <InfoTip label="About these figures" className="ml-3">
            Published datasets only, without facilities that are closed or not built yet. Population uses the latest census available for each area.
          </InfoTip>
        </p>
      </div>
      <dl className="mt-6 grid grid-cols-2 border-y border-sand-200 lg:grid-cols-4">
        {figures.map((f, i) => (
          <div key={f.label} className={clsx('border-sand-200 py-5 lg:py-6', i % 2 === 1 && 'border-l pl-5', i >= 2 && 'border-t lg:border-t-0', i >= 1 && 'lg:border-l lg:pl-8')}>
            <dt className="text-sm text-stone-600">{f.label}</dt>
            <dd className="tabular mt-1 font-display text-2xl font-semibold text-ink sm:text-[32px] sm:leading-tight">{f.value}</dd>
            <dd className="tabular mt-1 text-[13px] leading-snug text-stone-500">{f.note}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The areas in the place, ranked. A row leads one level deeper, a barangay to the map. */
function Ranking({
  shown: { area, level, rows, summary, regions },
  metric,
  type,
  categories,
  groups,
  onOpen,
}: {
  shown: Shown;
  metric: AreaMetric;
  type: Category | null;
  categories: Category[];
  groups: Group[];
  onOpen: (code: string | null) => void;
}) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const [fewestFirst, setFewestFirst] = useState(false);
  // The names of provinces tell cities of the same name apart.
  const spread = level === 'municipality' && area?.level !== 'province';
  const { data: provinces } = useApi<Stats>(spread ? '/public/statistics?level=province' : null);
  const provinceNames = useMemo(() => new Map((provinces?.data ?? []).map((p) => [p.psgcCode, p.psgcCode.startsWith('13') ? 'Metro Manila' : placeName(p.name, 'province').name])), [provinces]);

  const counts = metric === 'per10k' || metric === 'facilities';
  const { values, digits, mark } = useMemo(() => {
    const counted = (r: AreaStatRow) => (type ? (r.byCategory[type.code] ?? 0) : r.facilities);
    const measure = (r: AreaStatRow) =>
      ({
        per10k: () => (r.population ? (counted(r) / r.population) * 10_000 : null),
        density: () => (r.population && r.areaKm2 ? r.population / r.areaKm2 : null),
        population: () => r.population,
        facilities: () => counted(r),
      })[metric]();
    const values = new Map(rows.map((r) => [r.psgcCode, { counted: counted(r), value: measure(r) }]));
    const { population, areaKm2 } = regions.summary;
    const all = regions.data.reduce((n, r) => n + counted(r), 0);
    // Only a rate can be compared between a city and the country.
    const national = metric === 'per10k' ? (all / population) * 10_000 : metric === 'density' ? population / areaKm2 : null;
    const top = Math.max(national ?? 0, ...[...values.values()].map((v) => v.value ?? 0));
    return { values, digits: metric !== 'per10k' ? 0 : top >= 5 ? 1 : top >= 0.2 ? 2 : 3, mark: national === null ? null : { label: 'Philippines', value: national } };
  }, [rows, regions, metric, type]);
  const format = (v: number) => v.toLocaleString('en-PH', { minimumFractionDigits: digits, maximumFractionDigits: digits });

  const sorted = useMemo(() => {
    const of = (r: AreaStatRow) => values.get(r.psgcCode)!.value;
    // Areas without a census figure come last either way; equal ones by name.
    return [...rows].sort((a, b) => {
      const [x, y] = [of(a), of(b)];
      if (x === null || y === null) return x === y ? a.name.localeCompare(b.name) : x === null ? 1 : -1;
      return (fewestFirst ? x - y : y - x) || a.name.localeCompare(b.name);
    });
  }, [rows, values, fewestFirst]);

  const href = (r: AreaStatRow) => (level === 'barangay' ? `/explore?area=${r.psgcCode}` : `/statistics?area=${r.psgcCode}`);
  const inside = area?.level === 'barangay' ? area.municipalityName : area?.name;
  const levels = RANKED_IN[area?.level ?? 'country'];
  const facilitiesOf = type ? type.name : 'Facilities';
  const withoutCensus = summary.areas - summary.areasWithPopulation;

  return (
    <section aria-labelledby="ranking-heading" className="min-w-0">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h3 id="ranking-heading" className="text-xl font-semibold text-ink">
          {countOf(rows.length, level)}
        </h3>
        <div className="flex items-center gap-2">
          <Segmented
            ariaLabel="Show the areas as"
            value={view}
            onChange={setView}
            options={[
              { value: 'chart', label: 'Chart' },
              { value: 'table', label: 'Table' },
            ]}
          />
          <Button
            size="sm"
            variant="secondary"
            icon={<Download className="size-3.5" aria-hidden />}
            onClick={() => saveAreas(`${inside ?? 'Philippines'} ${PLURAL[level]}`, rows, categories, spread ? provinceNames : undefined)}
          >
            CSV
            <span className="sr-only"> file of these areas</span>
          </Button>
        </div>
      </div>
      <div className="mt-2 flex min-h-11 flex-wrap items-center gap-2">
        {levels.length > 1 ? (
          <TextSelect boxed label="Areas to rank" value={level} onChange={(e) => go({ level: e.target.value === levels[0] ? null : e.target.value }, true)}>
            {levels.map((l) => (
              <option key={l} value={l}>
                {PLURAL[l]}
              </option>
            ))}
          </TextSelect>
        ) : null}
        <TextSelect boxed label="Rank by" value={metric} onChange={(e) => go({ by: e.target.value === 'per10k' ? null : e.target.value }, true)}>
          {Object.entries(AREA_METRICS).map(([key, m]) => (
            <option key={key} value={key}>
              {m.label}
            </option>
          ))}
        </TextSelect>
        {counts ? (
          <TextSelect boxed label="Type of facility that counts" value={type?.code ?? ''} onChange={(e) => go({ type: e.target.value || null }, true)}>
            <option value="">All types</option>
            {groups.map((g) => {
              const inGroup = categories.filter((c) => c.groupCode === g.code);
              return inGroup.length ? (
                <optgroup key={g.code} label={g.name}>
                  {inGroup.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              ) : null;
            })}
          </TextSelect>
        ) : null}
        {view === 'chart' ? <SortButton fewestFirst={fewestFirst} onChange={setFewestFirst} className="sm:ml-auto" /> : null}
      </div>

      <div key={view} className="mt-3 animate-fade-in">
        {view === 'table' ? (
          <DataTable
            rows={rows}
            rowKey={(r) => r.psgcCode}
            maxHeight={640}
            dense
            highlightKey={area?.psgcCode}
            initialSort={{ key: metric, dir: 'desc' }}
            columns={[
              {
                key: 'name',
                header: level === 'municipality' ? 'City or municipality' : level[0]!.toUpperCase() + level.slice(1),
                sortValue: (r) => placeName(r.name, r.level).name,
                render: (r) => (
                  <a
                    href={href(r)}
                    className="font-medium text-ink underline-offset-4 hover:underline"
                    onClick={(e) => {
                      if (level === 'barangay' || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                      e.preventDefault();
                      onOpen(r.psgcCode);
                    }}
                  >
                    {placeName(r.name, r.level).name}
                    {spread ? <span className="block text-xs font-normal text-stone-500">{provinceNames.get(r.psgcCode.slice(0, 5))}</span> : null}
                  </a>
                ),
              },
              { key: 'population', header: 'Population', align: 'right', sortValue: (r) => r.population, render: (r) => formatNumber(r.population) },
              { key: 'facilities', header: facilitiesOf, align: 'right', sortValue: (r) => values.get(r.psgcCode)!.counted, render: (r) => formatNumber(values.get(r.psgcCode)!.counted) },
              {
                key: 'per10k',
                header: 'Per 10,000',
                align: 'right',
                sortValue: (r) => (r.population ? values.get(r.psgcCode)!.counted / r.population : null),
                render: (r) => formatNumber(r.population ? (values.get(r.psgcCode)!.counted / r.population) * 10_000 : null, Math.max(2, digits)),
              },
              { key: 'density', header: 'People / km²', align: 'right', sortValue: (r) => r.density, render: (r) => formatNumber(r.density) },
            ]}
          />
        ) : rows.length ? (
          <RankedBars
            rows={sorted.map((r) => ({
              key: r.psgcCode,
              name: placeName(r.name, r.level).name,
              detail: spread ? provinceNames.get(r.psgcCode.slice(0, 5)) : null,
              value: values.get(r.psgcCode)!.value,
              href: href(r),
            }))}
            label={`${countOf(rows.length, level)} by ${metric === 'per10k' ? `${facilitiesOf.toLowerCase()} per 10,000 people` : metric === 'facilities' ? `number of ${facilitiesOf.toLowerCase()}` : AREA_METRICS[metric].label.toLowerCase()}`}
            format={format}
            mark={mark}
            current={area?.psgcCode}
            onPick={level === 'barangay' ? undefined : onOpen}
            first={FIRST}
            showAll={`Show all ${countOf(rows.length, level)}`}
            noValue="no census figure"
          />
        ) : (
          <p className="text-sm text-stone-500">The boundaries for this level have not been loaded yet.</p>
        )}
      </div>
      {withoutCensus ? (
        <p className="mt-3 text-[13px] text-stone-500">
          {countOf(withoutCensus, level)} without a census figure.
        </p>
      ) : null}
    </section>
  );
}

/** The types of facilities of the place, against the country or any other place. */
function Types({ shown: { area, regions }, type, withCode, categories }: { shown: Shown; type: Category | null; withCode: string | null; categories: Category[] }) {
  const otherCode = area && withCode !== area.psgcCode ? withCode : null;
  const { data: otherData, error } = useApi<{ data: AreaDetail }>(otherCode ? `/public/boundaries/${encodeURIComponent(otherCode)}` : null);
  const country = useMemo<CountedPlace>(() => ({ name: 'the Philippines', population: regions.summary.population, counts: sum(regions.data) }), [regions]);
  const here = useMemo(() => (area ? detailed(area) : country), [area, country]);
  const otherArea = otherCode && !error ? (otherData?.data ?? null) : null;
  const other = useMemo(() => (area ? (otherArea ? detailed(otherArea) : country) : null), [area, otherArea, country]);
  const loading = Boolean(otherCode && !error && otherArea?.psgcCode !== otherCode);

  const choose = (code: string | null) => {
    go({ type: code, ...(code ? { by: null } : {}) }, true);
    // On phones the ranking is above this list.
    const ranking = document.getElementById('ranking-heading');
    if (code && ranking && ranking.getBoundingClientRect().bottom < 64) ranking.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  const picker: ReactNode = area ? (
    <OtherPlacePicker key={area.psgcCode} area={area} parents={larger(area)} value={otherCode && !error ? otherCode : null} valueName={other?.name ?? ''} onChange={(code) => go({ with: code }, true)} />
  ) : null;
  return (
    <div className={clsx('min-w-0 transition-opacity duration-200', loading && 'opacity-55')}>
      {/* An unknown place in a link is left out; the comparison is then with the country. */}
      {error && error.status !== 404 && error.status !== 400 ? <LoadProblem error={error} className="mb-6" /> : null}
      <TypeComparison here={here} other={other} categories={categories} type={type?.code ?? null} onType={choose} picker={picker} />
    </div>
  );
}

/** The outline of the page while its first place loads. */
function Waiting() {
  return (
    <div role="status" className="mx-auto max-w-7xl px-4 pb-24 pt-4 sm:px-6">
      <span className="sr-only">Loading the figures</span>
      <div aria-hidden className="animate-pulse">
        <div className="h-10 w-56 rounded-lg bg-sand-200" />
        <div className="mt-8 grid grid-cols-2 gap-px border-y border-sand-200 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="py-6">
              <div className="h-4 w-28 rounded bg-sand-200" />
              <div className="mt-3 h-8 w-36 rounded-lg bg-sand-200" />
            </div>
          ))}
        </div>
        <div className="mt-12 grid gap-x-16 gap-y-14 lg:grid-cols-2">
          {Array.from({ length: 2 }, (_, side) => (
            <div key={side} className="space-y-4">
              <div className="h-6 w-40 rounded-lg bg-sand-200" />
              {Array.from({ length: 10 }, (_, i) => (
                <div key={i} className="h-5 rounded bg-sand-200" style={{ width: `${92 - i * 6}%` }} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
