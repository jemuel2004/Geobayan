'use client';

import clsx from 'clsx';
import { ArrowUpRight, Check, Copy, Download } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { PageHero } from '@/components/layout/page-hero';
import type { Layer } from '@/components/layers/scene';
import { buttonClass } from '@/components/ui/button';
import { Alert } from '@/components/ui/feedback';
import { LoadProblem } from '@/components/ui/load-problem';
import { errorMessage, insist, useApi } from '@/lib/api';
import { API_URL } from '@/lib/config';
import { formatDate, formatNumber, placeName } from '@/lib/format';
import { useCategories } from '@/lib/hooks';
import type { AreaStatRow, Dataset, Level, Overview } from '@/lib/types';
import { saveAreas } from './area-csv';
import { SearchBox } from './search-box';

const LayeredIsland = dynamic(() => import('@/components/layers/layered-island'), { ssr: false });

/** The island in the picture: small enough to see every barangay of it. */
const ISLAND = { code: '17040', name: 'Marinduque' };

const heading = 'text-balance text-3xl font-semibold leading-[1.1] text-ink sm:text-4xl sm:leading-[1.1]';

/**
 * Where everything on the site comes from, and how to take it along. The datasets are the layers of one real island
 * beside them: pointing at one lifts its layer.
 */
export function DataView() {
  const { data, error } = useApi<{ data: Dataset[] }>('/public/datasets');
  const [active, setActive] = useState<Layer | null>(null);
  return (
    <div>
      <PageHero
        title="Every source, out in the open."
        description="A map is a stack of datasets. These are the ones behind GeoBayan: check them, take them, reuse them."
        picture={
          <div className="lg:sticky lg:top-20">
            {/* The box is there before the picture has loaded, so the text below does not move. */}
            <div className="h-[min(92vw,420px)] lg:h-[min(580px,calc(100dvh-170px))]">
              <LayeredIsland area={ISLAND.code} name={ISLAND.name} active={active} className="h-full" />
            </div>
            <p className="mt-1 text-center text-[13px] text-stone-600">
              <Link href={`/explore?area=${ISLAND.code}`} className="font-semibold text-ink underline-offset-4 hover:underline">
                {ISLAND.name}
              </Link>
              , layer by layer. Drag to turn it.
            </p>
          </div>
        }
      >
        {error ? (
          <LoadProblem error={error} className="mt-8" />
        ) : (
          <Datasets datasets={data?.data} active={active} onPoint={setActive} />
        )}
      </PageHero>
      <Downloads />
      <Developers />
    </div>
  );
}

/** A small version of the layer in the picture. */
const MARK: Record<Layer, ReactNode> = {
  boundaries: <path d="M2 11 10 6l8 5-8 5zM6 8.5l8 5M14 8.5l-8 5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />,
  population: (
    <g fill="currentColor">
      <path d="M1.5 12 5 10l3.5 2v3L5 17l-3.500-2z" opacity=".6" />
      <path d="M11.500 13 15 11l3.500 2v2L15 17l-3.500-2z" opacity=".6" />
      <path d="M6.500 5 10 3l3.500 2v8L10 15l-3.500-2z" />
    </g>
  ),
  facilities: (
    <g stroke="currentColor" strokeWidth="1.300" fill="currentColor">
      <path d="M4.500 16V8.500M10 17.500V6M15.500 15V7.500" />
      <circle cx="4.500" cy="7" r="1.900" />
      <circle cx="10" cy="4.500" r="1.900" />
      <circle cx="15.500" cy="6" r="1.900" />
    </g>
  ),
};

function Datasets({ datasets, active, onPoint }: { datasets?: Dataset[]; active: Layer | null; onPoint: (layer: Layer | null) => void }) {
  if (datasets && !datasets.length) return <p className="mt-8 max-w-md text-[15px] leading-relaxed text-stone-600">No dataset is published yet. Datasets appear here once the LGU publishes them.</p>;
  return (
    <ul className="mt-8 border-t border-ink/15" onMouseLeave={() => onPoint(null)}>
      {datasets
        ? datasets.map((d) => {
            const on = active === d.kind;
            const extra = [d.description, d.coverageArea ? `Covers ${d.coverageArea}.` : null, d.attribution && d.attribution !== d.sourceName ? `Credit: ${d.attribution}` : null].filter(Boolean);
            return (
              <li
                key={d.id}
                // A finger has no pointer to rest on the row: a tap does the same.
                onMouseEnter={() => onPoint(d.kind)}
                onClick={() => onPoint(d.kind)}
                onFocus={() => onPoint(d.kind)}
                onBlur={() => onPoint(null)}
                className="grid grid-cols-[1.25rem_1fr_auto] gap-x-3.5 border-b border-ink/15 py-4"
              >
                <svg viewBox="0 0 20 20" aria-hidden className={clsx('mt-1 size-5 transition-colors', on ? 'text-brand-600 dark:text-sun-300' : 'text-stone-500')}>
                  {MARK[d.kind]}
                </svg>
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold leading-snug text-ink">
                    {d.name}
                    {d.isDemo ? <span className="ml-2 align-middle font-sans text-xs font-semibold tracking-normal text-sun-700">Demo data</span> : null}
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-stone-600">
                    {d.sourceUrl ? (
                      <a href={d.sourceUrl} target="_blank" rel="noreferrer" className="font-medium text-brand-700 underline decoration-brand-300 underline-offset-[3px] hover:decoration-current dark:text-brand-300">
                        {d.sourceName ?? 'Source'}
                        <ArrowUpRight aria-hidden className="mb-0.5 ml-0.5 inline size-3.5" />
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    ) : (
                      (d.sourceName ?? 'Source not given')
                    )}
                  </p>
                  <p className="text-sm leading-relaxed text-stone-600">
                    {[d.license ?? 'License not given', d.publishedAt ? `published ${formatDate(d.publishedAt, false)}` : null].filter(Boolean).join(', ')}
                  </p>
                  {extra.map((line) => (
                    <p key={line} className="text-[13px] leading-relaxed text-stone-500">
                      {line}
                    </p>
                  ))}
                </div>
                <p className="text-right">
                  <span className="tabular block font-display text-lg font-semibold leading-snug text-ink">{formatNumber(d.recordCount)}</span>
                  <span className="text-[13px] text-stone-500">records</span>
                </p>
              </li>
            );
          })
        : Array.from({ length: 3 }, (_, i) => (
            <li key={i} aria-hidden className="border-b border-ink/15 py-4">
              <div className="h-[74px] animate-pulse rounded-lg bg-ink/5 dark:bg-white/5" />
            </li>
          ))}
    </ul>
  );
}

const TABLES: { level: Level; name: string }[] = [
  { level: 'region', name: 'Regions' },
  { level: 'province', name: 'Provinces' },
  { level: 'municipality', name: 'Cities and municipalities' },
];

/** Files for a spreadsheet: every area with its figures, and the facilities of one place. */
function Downloads() {
  const { data: summary } = useApi<{ data: Overview }>('/public/summary');
  const { categories } = useCategories(true);
  const [loading, setLoading] = useState<Level | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [place, setPlace] = useState(ISLAND);
  const totals = summary?.data.totals;
  const areas: Partial<Record<Level, number | undefined>> = { region: totals?.regions, province: totals?.provinces, municipality: totals?.municipalities };

  const save = async (level: Level, name: string) => {
    setLoading(level);
    setProblem(null);
    try {
      const [{ data: rows }, provinces] = await Promise.all([
        insist<{ data: AreaStatRow[] }>(`/public/statistics?level=${level}`),
        level === 'municipality' ? insist<{ data: AreaStatRow[] }>('/public/statistics?level=province') : null,
      ]);
      saveAreas(name, rows, categories, provinces ? new Map(provinces.data.map((p) => [p.psgcCode, p.name])) : undefined);
    } catch (err) {
      setProblem(errorMessage(err));
    }
    setLoading(null);
  };

  return (
    <section className="mx-auto grid max-w-7xl gap-x-16 gap-y-8 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:py-24">
      <div>
        <h2 className={heading}>Take it with you.</h2>
        <p className="mt-4 max-w-md text-[17px] leading-relaxed text-stone-600">
          Tables for Excel, Google Sheets or your own program, made from what is published right now. Every row carries its PSGC code, so the tables fit together.
        </p>
      </div>
      <div>
        <ul className="border-t border-sand-300">
          {TABLES.map(({ level, name }) => (
            <li key={level} className="flex items-center gap-4 border-b border-sand-300 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="text-[17px] font-semibold leading-snug text-ink">{name}</p>
                <p className="text-sm leading-relaxed text-stone-600">{areas[level] ? `${formatNumber(areas[level])} rows: ` : ''}population, land area, facilities by type</p>
              </div>
              <button type="button" disabled={loading !== null || !categories.length} onClick={() => save(level, name)} className={buttonClass('secondary', 'md', 'shrink-0 pointer-coarse:h-11')}>
                <Download className={clsx('size-4', loading === level && 'animate-bounce')} aria-hidden />
                CSV<span className="sr-only"> file: {name}</span>
              </button>
            </li>
          ))}
          <li className="border-b border-sand-300 py-3.5">
            <div className="flex items-center gap-4">
              <div className="min-w-0 flex-1">
                <p className="text-[17px] font-semibold leading-snug text-ink">Facilities in {place.name}</p>
                <p className="text-sm leading-relaxed text-stone-600">Each with its type, position, barangay, source and license</p>
              </div>
              <a href={`${API_URL}/public/facilities.csv?area=${place.code}`} download className={buttonClass('secondary', 'md', 'shrink-0 pointer-coarse:h-11')}>
                <Download className="size-4" aria-hidden />
                CSV<span className="sr-only"> file: facilities in {place.name}</span>
              </a>
            </div>
            <SearchBox
              id="download-place"
              label="Choose another place for the facilities"
              placeholder="Another region, province, city or barangay"
              placesOnly
              onPick={(hit) => hit.kind === 'area' && setPlace({ code: hit.area.psgcCode, name: placeName(hit.area.name, hit.area.level).name })}
              className="mt-3 max-w-md !rounded-xl !p-0 !shadow-none [&_input]:!h-11"
            />
          </li>
        </ul>
        {problem ? (
          <Alert tone="danger" className="mt-4">
            {problem}
          </Alert>
        ) : null}
      </div>
    </section>
  );
}

const ENDPOINTS: { path: string; what: string }[] = [
  { path: '/public/statistics?level=region', what: 'Population and facilities by type of every region, province, city or barangay' },
  { path: '/public/facilities?area=17040&categories=hospital', what: 'Facilities with their position, page by page' },
  { path: '/public/nearest?lat=14.5995&lng=120.9842&category=hospital', what: 'What is closest to a place, with distance and direction' },
  { path: '/public/boundaries/geojson?level=municipality&parent=17040', what: 'Outlines of areas as GeoJSON' },
  { path: '/public/datasets', what: 'Sources, licenses and dates' },
];

/** The same data for programs: real addresses that open in the browser. */
function Developers() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (path: string) => {
    try {
      await navigator.clipboard.writeText(new URL(`${API_URL}${path}`, window.location.origin).href);
      setCopied(path);
      setTimeout(() => setCopied((now) => (now === path ? null : now)), 1800);
    } catch {
      // No access to the clipboard: the address can still be opened and copied from there.
    }
  };
  return (
    <section className="border-t border-sand-200">
      <div className="mx-auto grid max-w-7xl gap-x-16 gap-y-8 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:py-24">
        <div>
          <h2 className={heading}>Build on it.</h2>
          <p className="mt-4 max-w-md text-[17px] leading-relaxed text-stone-600">
            The same data as JSON, for any website or program. No key and no account, up to 600 requests a minute. Please credit the source of each dataset.
          </p>
        </div>
        <ul className="min-w-0 border-t border-sand-300">
          {ENDPOINTS.map(({ path, what }) => (
            <li key={path} className="flex items-start gap-3 border-b border-sand-300 py-3.5">
              <div className="min-w-0 flex-1">
                <a href={`${API_URL}${path}`} target="_blank" rel="noreferrer" className="break-all font-mono text-[13px] font-medium leading-relaxed text-brand-700 underline-offset-4 hover:underline dark:text-brand-300">
                  {API_URL}
                  {path}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
                <p className="mt-0.5 text-sm leading-relaxed text-stone-600">{what}</p>
              </div>
              <button type="button" onClick={() => copy(path)} aria-label={copied === path ? 'Address copied' : `Copy the address ${path}`} className="grid size-9 shrink-0 place-items-center rounded-lg text-stone-500 hover:bg-sand-100 hover:text-ink pointer-coarse:size-11">
                {copied === path ? <Check className="size-4 text-leaf-600" aria-hidden /> : <Copy className="size-4" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
