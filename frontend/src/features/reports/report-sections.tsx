'use client';

import type { ReactNode } from 'react';
import { BarListChart } from '@/components/charts/bar-list-chart';
import { NeedBadge } from '@/components/ui/badge';
import { DataTable } from '@/components/ui/data-table';
import { formatDistance, formatNumber, formatPercent, KIND_LABEL, LEVEL_LABEL } from '@/lib/format';
import { SEQUENTIAL, SERIES } from '@/lib/palette';
import type { AreaDetail, BarangayGap, CoverageResult, GapResult } from '@/lib/types';
import { bandColor, NONE_BAND } from '@/features/analysis/bands';

const ROW_LIMIT = 100;

export function Section({ title, children, note }: { title: string; children: ReactNode; note?: ReactNode }) {
  return (
    <section className="print-avoid-break mt-6">
      <h2 className="mb-2 border-b border-stone-200 pb-1 text-base font-semibold text-stone-900">{title}</h2>
      {children}
      {note ? <p className="mt-1.5 text-xs text-stone-500">{note}</p> : null}
    </section>
  );
}

function Facts({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      {items.map((i) => (
        <div key={i.label} className="rounded-md border border-stone-200 px-3 py-2">
          <dt className="text-[11px] text-stone-500">{i.label}</dt>
          <dd className="text-base font-semibold text-stone-900">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function TableBox({ children }: { children: ReactNode }) {
  return <div className="rounded-md border border-stone-200">{children}</div>;
}

// ---------------------------------------------------------------------------

interface InventoryRow {
  code: string;
  category: string;
  group: string;
  count: number;
  per10k: number | null;
  populationPerFacilityThreshold: number | null;
  needed: number | null;
  shortfall: number | null;
}

export interface AreaProfileResult {
  area: AreaDetail;
  inventory: InventoryRow[];
  childLevel: string | null;
  subAreas: { psgcCode: string; name: string; population: number | null; areaKm2: number | null; density: number | null; facilities: number; facilitiesPer10k: number | null }[];
  underserved: { categories: { code: string; name: string }[]; summary: GapResult['summary']; top: Omit<BarangayGap, 'categories'>[] } | null;
}

export function AreaProfileReport({ result }: { result: AreaProfileResult }) {
  const a = result.area;
  const total = result.inventory.reduce((s, r) => s + r.count, 0);
  const inventory = result.inventory.filter((r) => r.count > 0 || r.populationPerFacilityThreshold);
  return (
    <>
      <Section title={`${a.name} (${LEVEL_LABEL[a.level]})`}>
        <Facts
          items={[
            { label: `Population${a.censusYear ? ` (${a.censusYear})` : ''}`, value: formatNumber(a.population) },
            { label: 'Households', value: formatNumber(a.households) },
            { label: 'Land area', value: `${formatNumber(a.areaKm2, 1)} km²` },
            { label: 'People per km²', value: formatNumber(a.population && a.areaKm2 ? a.population / a.areaKm2 : null) },
            { label: 'Facilities', value: formatNumber(total) },
            { label: 'Per 10,000 people', value: formatNumber(a.population ? (total / a.population) * 10000 : null, 2) },
          ]}
        />
      </Section>
      <Section title="Facility inventory" note="Needed = population / planning threshold (people per facility), rounded up. Thresholds are LGU-configurable planning defaults.">
        <TableBox>
          <DataTable
            dense
            rows={inventory}
            rowKey={(r) => r.code}
            columns={[
              { key: 'category', header: 'Category' },
              { key: 'group', header: 'Group' },
              { key: 'count', header: 'Facilities', align: 'right', render: (r) => formatNumber(r.count) },
              { key: 'per10k', header: 'Per 10k', align: 'right', render: (r) => formatNumber(r.per10k, 2) },
              { key: 't', header: 'Threshold', align: 'right', render: (r) => (r.populationPerFacilityThreshold ? `1 : ${formatNumber(r.populationPerFacilityThreshold)}` : '—') },
              { key: 'needed', header: 'Needed', align: 'right', render: (r) => formatNumber(r.needed) },
              { key: 'shortfall', header: 'Shortfall', align: 'right', render: (r) => (r.shortfall ? <strong>{formatNumber(r.shortfall)}</strong> : formatNumber(r.shortfall)) },
            ]}
          />
        </TableBox>
      </Section>
      {result.subAreas.length ? (
        <Section title={`${LEVEL_LABEL[result.childLevel ?? ''] ?? 'Sub-area'} comparison`}>
          <TableBox>
            <DataTable
              dense
              rows={result.subAreas}
              rowKey={(r) => r.psgcCode}
              initialSort={{ key: 'per10k', dir: 'asc' }}
              columns={[
                { key: 'name', header: 'Name', sortValue: (r) => r.name },
                { key: 'population', header: 'Population', align: 'right', sortValue: (r) => r.population, render: (r) => formatNumber(r.population) },
                { key: 'density', header: 'People / km²', align: 'right', sortValue: (r) => r.density, render: (r) => formatNumber(r.density) },
                { key: 'facilities', header: 'Facilities', align: 'right', sortValue: (r) => r.facilities, render: (r) => formatNumber(r.facilities) },
                { key: 'per10k', header: 'Per 10k', align: 'right', sortValue: (r) => r.facilitiesPer10k, render: (r) => formatNumber(r.facilitiesPer10k, 2) },
              ]}
            />
          </TableBox>
        </Section>
      ) : null}
      {result.underserved ? (
        <Section
          title="Most underserved barangays"
          note={`Underserved Index using: ${result.underserved.categories.map((c) => c.name).join(', ')}.`}
        >
          <p className="mb-2 text-sm text-stone-700">
            {formatNumber(result.underserved.summary.counts.high)} high-need, {formatNumber(result.underserved.summary.counts.moderate)} moderate and{' '}
            {formatNumber(result.underserved.summary.counts.low)} low-need barangays ({formatNumber(result.underserved.summary.population.high)} people in high-need
            barangays).
          </p>
          <TableBox>
            <DataTable
              dense
              rows={result.underserved.top}
              rowKey={(r) => r.psgcCode}
              columns={[
                { key: 'rank', header: '#', align: 'right' },
                { key: 'name', header: 'Barangay' },
                { key: 'm', header: 'City / Mun.', render: (r) => r.municipalityName ?? '—' },
                { key: 'pop', header: 'Population', align: 'right', render: (r) => formatNumber(r.population) },
                { key: 'index', header: 'Index', align: 'right', render: (r) => formatNumber(r.index, 3) },
                { key: 'need', header: 'Need', render: (r) => <NeedBadge need={r.needClass} /> },
              ]}
            />
          </TableBox>
        </Section>
      ) : null}
    </>
  );
}

export function AccessibilityReport({ result }: { result: CoverageResult }) {
  const s = result.summary;
  const rows = [...result.rows].sort((a, b) => (b.distanceM ?? Infinity) - (a.distanceM ?? Infinity));
  return (
    <>
      <Section title={`${result.category.name} within ${formatDistance(result.radiusM)} - ${result.area.name}`}>
        <Facts
          items={[
            { label: 'Population covered', value: formatPercent(s.populationCoverage) },
            { label: 'People covered', value: formatNumber(s.populationCovered) },
            { label: 'Barangays covered', value: `${formatNumber(s.barangaysCovered)} / ${formatNumber(s.barangays)}` },
            { label: 'Average distance', value: formatDistance(s.meanDistanceM) },
            { label: 'Farthest barangay', value: formatDistance(s.maxDistanceM) },
            { label: 'None inside barangay', value: formatNumber(s.barangaysWithoutFacilityInside) },
          ]}
        />
      </Section>
      <Section title="People by distance to the nearest facility">
        <div className="grid gap-4 lg:grid-cols-2">
          <BarListChart
            data={result.bands.map((b) => ({ label: b.label, value: b.population, color: b.key === 'none' ? NONE_BAND.color : bandColor(b.key) }))}
            valueLabel="People"
            labelWidth={120}
            showValues
          />
          <TableBox>
            <DataTable
              dense
              rows={result.bands}
              rowKey={(b) => b.key}
              columns={[
                { key: 'label', header: 'Distance' },
                { key: 'barangays', header: 'Barangays', align: 'right', render: (b) => formatNumber(b.barangays) },
                { key: 'population', header: 'People', align: 'right', render: (b) => formatNumber(b.population) },
              ]}
            />
          </TableBox>
        </div>
      </Section>
      {result.byMunicipality.length ? (
        <Section title="Coverage by city / municipality">
          <TableBox>
            <DataTable
              dense
              rows={result.byMunicipality}
              rowKey={(m) => m.psgcCode}
              columns={[
                { key: 'name', header: 'City / municipality' },
                { key: 'b', header: 'Barangays', align: 'right', render: (m) => formatNumber(m.barangays) },
                { key: 'c', header: 'Population covered', align: 'right', render: (m) => formatPercent(m.populationCoverage) },
                { key: 'd', header: 'Average distance', align: 'right', render: (m) => formatDistance(m.meanDistanceM) },
              ]}
            />
          </TableBox>
        </Section>
      ) : null}
      <Section title="Barangays (farthest first)" note={rows.length > ROW_LIMIT ? `First ${ROW_LIMIT} of ${rows.length} barangays; the CSV export contains all.` : undefined}>
        <TableBox>
          <DataTable
            dense
            rows={rows.slice(0, ROW_LIMIT)}
            rowKey={(r) => r.psgcCode}
            columns={[
              { key: 'name', header: 'Barangay' },
              { key: 'm', header: 'City / Mun.', render: (r) => r.municipalityName ?? '—' },
              { key: 'pop', header: 'Population', align: 'right', render: (r) => formatNumber(r.population) },
              { key: 'n', header: 'Nearest facility', render: (r) => r.nearestName ?? '—' },
              { key: 'd', header: 'Distance', align: 'right', render: (r) => formatDistance(r.distanceM) },
              { key: 'w', header: 'Within radius', render: (r) => (r.distanceM !== null && r.distanceM <= result.radiusM ? 'Yes' : 'No') },
            ]}
          />
        </TableBox>
      </Section>
      <Section title="Method">
        <p className="text-sm text-stone-700">{result.method}</p>
      </Section>
    </>
  );
}

export function GapReport({ result }: { result: GapResult }) {
  return (
    <>
      <Section title={`Underserved Index - ${result.area.name}`}>
        <Facts
          items={[
            { label: 'Barangays', value: formatNumber(result.summary.barangays) },
            { label: 'High need', value: formatNumber(result.summary.counts.high) },
            { label: 'Moderate need', value: formatNumber(result.summary.counts.moderate) },
            { label: 'Low need', value: formatNumber(result.summary.counts.low) },
            { label: 'People in high need', value: formatNumber(result.summary.population.high) },
            { label: 'Average index', value: formatNumber(result.summary.meanIndex, 3) },
          ]}
        />
      </Section>
      <Section title="Parameters">
        <ul className="list-disc space-y-0.5 pl-5 text-sm text-stone-700">
          <li>
            Weights: distance {result.weights.distance}, supply {result.weights.supply}, population {result.weights.population}
          </li>
          <li>
            Need classes: high ≥ {result.thresholds.high}, moderate ≥ {result.thresholds.moderate}
          </li>
          {result.categories.map((c) => (
            <li key={c.code}>
              {c.name}: service radius {formatDistance(c.serviceRadiusM)}
              {c.populationPerFacility ? `, planning threshold 1 per ${formatNumber(c.populationPerFacility)} people` : ''}
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Barangays beyond the service radius">
        <BarListChart
          data={result.summary.perCategory.map((p) => ({ label: p.name, value: (p.shareBeyondRadius ?? 0) * 100 }))}
          valueLabel="Share beyond radius"
          format={(v) => `${v.toFixed(0)}%`}
          labelWidth={170}
          showValues
        />
      </Section>
      <Section title="Ranked barangays" note={result.rows.length > ROW_LIMIT ? `First ${ROW_LIMIT} of ${result.rows.length}; the CSV export contains all.` : undefined}>
        <TableBox>
          <DataTable
            dense
            rows={result.rows.slice(0, ROW_LIMIT)}
            rowKey={(r) => r.psgcCode}
            columns={[
              { key: 'rank', header: '#', align: 'right' },
              { key: 'name', header: 'Barangay' },
              { key: 'm', header: 'City / Mun.', render: (r) => r.municipalityName ?? '—' },
              { key: 'pop', header: 'Population', align: 'right', render: (r) => formatNumber(r.population) },
              { key: 'index', header: 'Index', align: 'right', render: (r) => formatNumber(r.index, 3) },
              { key: 'need', header: 'Need', render: (r) => <NeedBadge need={r.needClass} /> },
              { key: 'd', header: 'Dist.', align: 'right', render: (r) => formatNumber(r.distanceScore, 2) },
              { key: 's', header: 'Supply', align: 'right', render: (r) => formatNumber(r.supplyScore, 2) },
              { key: 'p', header: 'Pop.', align: 'right', render: (r) => formatNumber(r.populationScore, 2) },
            ]}
          />
        </TableBox>
      </Section>
      <Section title="Method">
        <p className="text-sm text-stone-700">
          Underserved Index = weighted mean of (1) distance component: nearest-facility distance divided by twice the service radius, capped at 1;
          (2) supply component: 1 minus the 2SFCA accessibility ratio multiplied by the planning threshold, capped at 1; (3) population component:
          percent rank of barangay population within the area. Components without data are excluded and the weights renormalized.
        </p>
      </Section>
    </>
  );
}

export interface InventoryResult {
  target: number;
  totals: { facilities: number; boundaries: number; population: number; total: number };
  targetMet: boolean;
  progress: number;
  datasetsMissingLicense: number;
  byCategory: { category: string; group: string; count: number }[];
  bySource: { source: string; count: number }[];
  byLevel: { level: string; count: number }[];
  datasets: { id: string; name: string; kind: string; sourceName: string | null; license: string | null; recordCount: number; isPublished: boolean; isDemo: boolean; coverageArea: string | null }[];
  note: string;
}

export function InventoryReport({ result }: { result: InventoryResult }) {
  return (
    <>
      <Section title="Data acquisition target" note={result.note}>
        <div className="rounded-md border border-stone-200 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-3xl font-semibold text-stone-900">{formatNumber(result.totals.total)}</p>
            <p className="text-sm text-stone-600">
              of {formatNumber(result.target)} target records ·{' '}
              <strong className={result.targetMet ? 'text-green-800' : 'text-amber-800'}>{result.targetMet ? 'Target met' : 'Target not yet met'}</strong>
            </p>
          </div>
          {/* Meter: the track is a lighter step of the same blue ramp. */}
          <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full" style={{ background: SEQUENTIAL[0] }} role="progressbar" aria-valuenow={Math.round(result.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Progress toward the record target">
            <div className="h-full rounded-full" style={{ width: `${result.progress * 100}%`, background: SERIES[0] }} />
          </div>
          <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
            <div>
              <dt className="text-stone-500">Facility points</dt>
              <dd className="font-semibold">{formatNumber(result.totals.facilities)}</dd>
            </div>
            <div>
              <dt className="text-stone-500">Boundary polygons</dt>
              <dd className="font-semibold">{formatNumber(result.totals.boundaries)}</dd>
            </div>
            <div>
              <dt className="text-stone-500">Population records</dt>
              <dd className="font-semibold">{formatNumber(result.totals.population)}</dd>
            </div>
          </dl>
          {result.datasetsMissingLicense ? (
            <p className="mt-2 text-sm text-amber-800">{result.datasetsMissingLicense} dataset(s) with records have no license recorded.</p>
          ) : null}
        </div>
      </Section>
      <Section title="Datasets (sources and licenses)">
        <TableBox>
          <DataTable
            dense
            rows={result.datasets}
            rowKey={(d) => d.id}
            columns={[
              { key: 'name', header: 'Dataset', render: (d) => `${d.name}${d.isDemo ? ' (synthetic demo - excluded)' : ''}` },
              { key: 'kind', header: 'Kind', render: (d) => KIND_LABEL[d.kind] ?? d.kind },
              { key: 'records', header: 'Records', align: 'right', render: (d) => formatNumber(d.recordCount) },
              { key: 'source', header: 'Source', render: (d) => d.sourceName ?? '—' },
              { key: 'license', header: 'License', render: (d) => d.license ?? 'Missing' },
              { key: 'pub', header: 'Public', render: (d) => (d.isPublished ? 'Yes' : 'No') },
            ]}
          />
        </TableBox>
      </Section>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Facilities by category">
          <TableBox>
            <DataTable
              dense
              rows={result.byCategory}
              rowKey={(r) => r.category}
              columns={[
                { key: 'category', header: 'Category' },
                { key: 'group', header: 'Group' },
                { key: 'count', header: 'Records', align: 'right', render: (r) => formatNumber(r.count) },
              ]}
            />
          </TableBox>
        </Section>
        <div>
          <Section title="Boundaries by level">
            <TableBox>
              <DataTable
                dense
                rows={result.byLevel}
                rowKey={(r) => r.level}
                columns={[
                  { key: 'level', header: 'Level', render: (r) => LEVEL_LABEL[r.level] ?? r.level },
                  { key: 'count', header: 'Polygons', align: 'right', render: (r) => formatNumber(r.count) },
                ]}
              />
            </TableBox>
          </Section>
          <Section title="Facilities by source">
            <TableBox>
              <DataTable
                dense
                rows={result.bySource}
                rowKey={(r) => r.source}
                columns={[
                  { key: 'source', header: 'Source' },
                  { key: 'count', header: 'Records', align: 'right', render: (r) => formatNumber(r.count) },
                ]}
              />
            </TableBox>
          </Section>
        </div>
      </div>
    </>
  );
}
