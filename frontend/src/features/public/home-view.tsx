'use client';

import clsx from 'clsx';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { StripPlot } from '@/components/charts/strip-plot';
import { Reveal } from '@/components/motion/reveal';
import { ButtonLink } from '@/components/ui/button';
import { LoadProblem } from '@/components/ui/load-problem';
import { useApi } from '@/lib/api';
import { formatCompact, formatDate, formatNumber, formatPercent, placeName } from '@/lib/format';
import { useCategories } from '@/lib/hooks';
import type { AreaStatRow, Dataset, Overview } from '@/lib/types';
import { HomeHero } from './home-hero';
import { NearestPreview } from './nearest-preview';

/** Services every community uses; the others are on the statistics page. */
const EVERYDAY = ['health_center', 'school', 'kindergarten', 'police', 'fire_station', 'evacuation_center'];

const heading = 'text-balance text-3xl font-semibold leading-[1.1] text-ink sm:text-[44px]';

function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-block py-2 text-[15px] font-semibold text-brand-700 underline-offset-4 hover:underline dark:text-sun-300">
      {children} →
    </Link>
  );
}

/**
 * The public home page. Everything on it is the system's own live data, shown as what it is: the country as a model
 * built from real counts, the nearest services on a map, what barangays lack, and how regions compare.
 */
export function HomeView() {
  const { data, error } = useApi<{ data: Overview }>('/public/summary');
  const { data: datasets } = useApi<{ data: Dataset[] }>('/public/datasets');
  const { data: regions } = useApi<{ data: AreaStatRow[] }>('/public/statistics?level=region');
  const { categories, groups } = useCategories(true);
  const o = data?.data;

  return (
    <div>
      <HomeHero categories={categories} groups={groups} />

      {error ? (
        <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
          <LoadProblem error={error} />
        </div>
      ) : null}

      <KeyFigures overview={o} />
      <NearestPreview />
      {o ? <Missing overview={o} /> : null}
      <Compare regions={regions?.data} overview={o} />
      <Sources datasets={datasets?.data} />

      <section className="bg-brand-900 text-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-8 px-4 py-16 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:py-20">
          <div className="max-w-xl">
            <h2 className="text-3xl font-semibold leading-tight sm:text-4xl">Plan with the map, not guesswork.</h2>
            <p className="mt-3 text-white/70">LGU teams import data, measure access and print reports in one place.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/explore" size="lg" className="!bg-sun-400 !text-brand-950 hover:!bg-sun-300">
              Explore the map
            </ButtonLink>
            <ButtonLink href="/login" size="lg" variant="light">
              LGU sign in
            </ButtonLink>
          </div>
        </div>
      </section>
    </div>
  );
}

/** Plain numbers on hairlines, straight from the published data. */
function KeyFigures({ overview: o }: { overview?: Overview }) {
  const figures = [
    { label: 'Facilities mapped', value: o && formatNumber(o.totals.facilities) },
    { label: 'Barangays', value: o && formatNumber(o.totals.barangays) },
    { label: 'Cities and municipalities', value: o && formatNumber(o.totals.municipalities) },
    { label: o?.totals.censusYear ? `Residents, ${o.totals.censusYear} census` : 'Residents', value: o && formatCompact(o.totals.population) },
  ];
  return (
    <section aria-label="Key figures" className="border-b border-sand-200">
      <dl className="mx-auto grid max-w-7xl grid-cols-2 px-4 sm:px-6 lg:grid-cols-4">
        {figures.map((f, i) => (
          <div
            key={f.label}
            className={clsx('flex flex-col-reverse justify-end border-sand-200 py-7 lg:py-10', i % 2 === 1 && 'border-l pl-5', i >= 2 && 'border-t lg:border-t-0', i >= 1 && 'lg:border-l lg:pl-8')}
          >
            <dt className="mt-1.5 text-sm text-stone-600">{f.label}</dt>
            <dd className="tabular font-display text-3xl font-semibold text-ink sm:text-[42px] sm:leading-none">{f.value ?? '—'}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Share of all barangays without a mapped facility of each everyday type. */
function Missing({ overview: o }: { overview: Overview }) {
  const total = o.totals.barangays;
  const rows = o.barangaysWithout.filter((b) => EVERYDAY.includes(b.code)).sort((a, b) => b.barangays - a.barangays);
  if (!rows.length || !total) return null;
  const example = rows.find((r) => r.code === 'health_center') ?? rows[0]!;
  return (
    <section className="border-t border-sand-200 bg-sand-50 py-20 dark:bg-transparent lg:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <h2 className={heading}>See what’s missing.</h2>
          <p className="mt-4 text-[17px] leading-relaxed text-stone-600">
            {formatPercent(example.barangays / total, 0)} of barangays have no {example.name.toLowerCase().replace(' / ', ' or ')} mapped inside their borders. That is where to look first.
          </p>
        </div>
        <ul className="mt-12 border-t border-sand-300">
          {rows.map((r) => {
            const share = r.barangays / total;
            return (
              <li key={r.code} className="grid grid-cols-[1fr_auto] items-baseline gap-x-6 gap-y-2.5 border-b border-sand-300 py-4 md:grid-cols-[15rem_1fr_12.5rem] md:items-center md:py-5">
                <span className="text-[17px] font-semibold text-ink">{r.name}</span>
                <span aria-hidden className="max-md:order-last max-md:col-span-2">
                  <span className="block h-3 overflow-hidden rounded-[4px] bg-ink/[0.08] dark:bg-white/10">
                    <Reveal as="span" variant="fade" className="gb-bar block h-full">
                      <span className="block h-full rounded-[4px] bg-coral-500" style={{ width: `${share * 100}%` }} />
                    </Reveal>
                  </span>
                </span>
                <span className="tabular text-right">
                  <span className="font-display text-xl font-semibold text-ink">{formatPercent(share, share > 0.99 ? 1 : 0)}</span>
                  <span className="ml-2 text-sm text-stone-500">{formatNumber(r.barangays)}</span>
                </span>
              </li>
            );
          })}
        </ul>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-8 gap-y-1">
          <p className="max-w-xl text-sm text-stone-500">Share and number of the {formatNumber(total)} barangays without one on the map. Some exist and are not mapped yet.</p>
          <TextLink href="/about">How this is measured</TextLink>
        </div>
      </div>
    </section>
  );
}

/** Every region on one line by facilities per 10,000 residents. */
function Compare({ regions, overview: o }: { regions?: AreaStatRow[]; overview?: Overview }) {
  const points = (regions ?? [])
    .filter((r) => r.facilitiesPer10k !== null)
    .map((r) => ({ key: r.psgcCode, label: placeName(r.name, 'region').name, value: r.facilitiesPer10k!, href: `/explore?area=${r.psgcCode}` }));
  const mean = o?.totals.population ? { label: 'Philippines', value: (o.totals.facilities / o.totals.population) * 10_000 } : undefined;
  return (
    <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:py-28">
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
        <div className="max-w-2xl">
          <h2 className={heading}>Compare any two places.</h2>
          <p className="mt-4 text-[17px] leading-relaxed text-stone-600">Facilities for every 10,000 residents. Each dot is a region; provinces, cities and barangays are in the statistics.</p>
        </div>
        <TextLink href="/statistics">See the statistics</TextLink>
      </div>
      <div className="mt-10 min-h-48">
        {points.length ? <StripPlot points={points} mean={mean} format={(v) => formatNumber(v, 1)} label="Facilities per 10,000 residents by region" /> : null}
      </div>
    </section>
  );
}

/** Where the numbers come from. */
function Sources({ datasets }: { datasets?: Dataset[] }) {
  if (!datasets?.length) return null;
  const latest = [...datasets].sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '')).slice(0, 5);
  return (
    <section className="border-t border-sand-200">
      <div className="mx-auto grid max-w-7xl gap-x-16 gap-y-8 px-4 py-20 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:py-28">
        <div>
          <h2 className={heading}>Check the source.</h2>
          <p className="mt-4 max-w-md text-[17px] leading-relaxed text-stone-600">Every number on this site comes from a published dataset with its source, license and date. Reuse them freely.</p>
          <div className="mt-3">
            <TextLink href="/data">Browse open data</TextLink>
          </div>
        </div>
        <ul className="border-t border-sand-200">
          {latest.map((d) => (
            <li key={d.id} className="grid gap-x-6 gap-y-1 border-b border-sand-200 py-4 sm:grid-cols-[1fr_auto]">
              <span className="text-[17px] font-semibold text-ink">{d.name}</span>
              <span className="tabular text-[15px] text-stone-600 sm:text-right">{formatNumber(d.recordCount)} records</span>
              <span className="text-sm text-stone-500">{[d.sourceName, d.license].filter(Boolean).join(' · ')}</span>
              {d.publishedAt ? <span className="text-sm text-stone-500 sm:text-right">{formatDate(d.publishedAt, false)}</span> : null}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
