'use client';

import clsx from 'clsx';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { BarListChart } from '@/components/charts/bar-list-chart';
import { ChartFrame } from '@/components/charts/chart-frame';
import { TopoLines } from '@/components/decor/topo-lines';
import { AnnouncementChip } from '@/components/layout/public-banners';
import { Reveal } from '@/components/motion/reveal';
import { ButtonLink } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Alert } from '@/components/ui/feedback';
import { useApi } from '@/lib/api';
import { formatCompact, formatDate, formatNumber } from '@/lib/format';
import { useCategories } from '@/lib/hooks';
import type { AreaStatRow, Dataset, Overview } from '@/lib/types';
import { HeroSearch } from './hero-search';
import { NearestPreview } from './nearest-preview';
import { ServiceExplorer } from './service-explorer';

/** A section's short label, title and optional one-line summary. */
function SectionHead({ label, title, text, className }: { label: string; title: ReactNode; text?: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <p className="text-sm font-semibold text-brand-700">{label}</p>
      <h2 className="mt-2 max-w-2xl text-balance text-3xl font-semibold leading-[1.1] text-ink sm:text-4xl">{title}</h2>
      {text ? <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-stone-600">{text}</p> : null}
    </div>
  );
}

/**
 * The public home page. Its visuals are the system's own live data (nearest services on a map, national figures,
 * regional rankings, gaps), not decoration: what a visitor sees is what the portal does.
 */
export function HomeView() {
  const { data, error } = useApi<{ data: Overview }>('/public/summary');
  const { data: datasets } = useApi<{ data: Dataset[] }>('/public/datasets');
  const { data: regions } = useApi<{ data: AreaStatRow[] }>('/public/statistics?level=region');
  const { categories, groups } = useCategories(true);
  const o = data?.data;

  const gaps = (o?.barangaysWithout ?? []).map((b) => ({ label: b.name, value: b.barangays })).sort((a, b) => b.value - a.value);
  const topGap = gaps[0];
  const topRegions = (regions?.data ?? [])
    .filter((r) => r.facilitiesPer10k !== null)
    .sort((a, b) => b.facilitiesPer10k! - a.facilitiesPer10k!)
    .slice(0, 3);
  const published = datasets?.data ?? [];
  const lastPublished = published.map((d) => d.publishedAt).filter(Boolean).sort().at(-1) ?? null;

  const stats: { label: string; value: string; note?: string }[] = [
    { label: 'Facilities mapped', value: o ? formatNumber(o.totals.facilities) : '—' },
    { label: 'Barangays covered', value: o ? formatNumber(o.totals.barangays) : '—' },
    { label: 'Residents', value: o ? formatCompact(o.totals.population) : '—', note: o?.totals.censusYear ? `${o.totals.censusYear} census` : undefined },
    { label: 'Open datasets', value: datasets ? formatNumber(published.length) : '—' },
  ];

  return (
    <div>
      {/* ------------------------------------------------------------ hero */}
      <section className="relative overflow-hidden bg-brand-950 text-white">
        <TopoLines
          className="absolute inset-0 h-full w-full text-white/[0.045]"
          animate={false}
          centers={[
            { x: 1080, y: 160, seed: 1.3 },
            { x: 140, y: 760, seed: 4.1 },
          ]}
          rings={9}
        />
        <div className="relative mx-auto grid max-w-7xl gap-12 px-4 pb-16 pt-28 sm:px-6 lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-center lg:gap-16 lg:pb-24 lg:pt-36 xl:grid-cols-[minmax(0,1fr)_28rem]">
          <div className="max-w-2xl">
            <AnnouncementChip />
            <p className="text-sm font-semibold text-sun-300">Para sa bawat barangay</p>
            <h1 className="mt-4 text-[42px] font-semibold leading-[1.02] tracking-[-0.03em] sm:text-6xl xl:text-[68px]">
              Know what&apos;s near.
              <br />
              <span className="text-sun-300">See what&apos;s missing.</span>
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-white/70">
              Health centers, schools and other public services, mapped for every community and open for anyone to check.
            </p>
            <HeroSearch />
            <div className="mt-5 flex flex-wrap gap-x-7 gap-y-2 text-sm font-semibold">
              <Link href="/explore" className="-my-2 py-2 text-white underline-offset-4 hover:underline">
                Open the map →
              </Link>
              <Link href="/statistics" className="-my-2 py-2 text-white/70 underline-offset-4 hover:text-white hover:underline">
                Compare areas
              </Link>
              <Link href="/data" className="-my-2 py-2 text-white/70 underline-offset-4 hover:text-white hover:underline">
                Open data
              </Link>
            </div>
          </div>
          <NearestPreview />
        </div>

        {/* Key figures: plain numbers on hairlines, straight from the published data. */}
        <div className="relative border-t border-white/10">
          <dl className="mx-auto grid max-w-7xl grid-cols-2 px-4 sm:px-6 lg:grid-cols-4">
            {stats.map((s, i) => (
              <div
                key={s.label}
                className={clsx(
                  'border-white/10 py-6 lg:py-8',
                  i % 2 === 1 && 'border-l pl-5',
                  i >= 2 && 'border-t lg:border-t-0',
                  i >= 1 && 'lg:border-l lg:pl-8',
                )}
              >
                <dt className="text-sm text-white/60">{s.label}</dt>
                <dd className="tabular mt-1 font-display text-3xl font-semibold sm:text-4xl">{s.value}</dd>
                {s.note ? <dd className="mt-0.5 text-xs text-white/45">{s.note}</dd> : null}
              </div>
            ))}
          </dl>
        </div>
      </section>

      {error ? (
        <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
          <Alert tone={error.status === 503 ? 'warning' : 'danger'}>
            {error.status === 503 ? 'The public portal is currently unavailable.' : `Could not load figures: ${error.message}`}
          </Alert>
        </div>
      ) : null}

      {/* ----------------------------------------------------- what you can do */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:py-28">
        <Reveal>
          <SectionHead label="What you can do" title="Three questions, answered with one map" />
        </Reveal>
        <Reveal delay={80}>
          <ol className="mt-12 grid gap-px overflow-hidden rounded-2xl bg-sand-200 ring-1 ring-sand-200 md:grid-cols-3">
            <Step n="01" title="Find the nearest service" href="/explore" cta="Open the map">
              <p>Search a barangay or share your location. The map lists the closest health centers, schools and stations, with distances.</p>
              <Figure value={o ? formatNumber(o.totals.facilities) : '—'} label="facilities you can search" />
            </Step>
            <Step n="02" title="Compare areas" href="/statistics" cta="See the statistics">
              <p>Facilities per 10,000 residents for every region, province, city and barangay.</p>
              {topRegions.length ? (
                <div className="mt-5">
                  <p className="text-xs text-stone-400">Highest regions, per 10,000 residents</p>
                  <ul className="mt-2 space-y-1.5 text-sm">
                    {topRegions.map((r) => (
                      <li key={r.psgcCode} className="flex items-baseline justify-between gap-3">
                        <span className="truncate text-stone-600">{r.name}</span>
                        <span className="tabular font-semibold text-ink">{formatNumber(r.facilitiesPer10k, 1)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </Step>
            <Step n="03" title="Reuse the data" href="/data" cta="Browse open data">
              <p>Every dataset comes with its source, license and date, so others can check and reuse it.</p>
              <Figure
                value={datasets ? formatNumber(published.length) : '—'}
                label={lastPublished ? `published datasets · latest ${formatDate(lastPublished, false)}` : 'published datasets'}
              />
            </Step>
          </ol>
        </Reveal>
      </section>

      {/* ------------------------------------------------- service explorer */}
      <section className="border-y border-sand-200 bg-sand-100/70 py-20 lg:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <Reveal>
            <SectionHead label="On the map" title="What is mapped, by type of service" text="Choose a type to see how many facilities each category has." />
          </Reveal>
          <Reveal delay={80} className="mt-10">
            {groups.length ? <ServiceExplorer categories={categories} groups={groups} /> : <div className="h-72 rounded-2xl bg-white/70" />}
          </Reveal>
        </div>
      </section>

      {/* -------------------------------------------------------------- gaps */}
      {gaps.length ? (
        <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:py-28">
          <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
            <Reveal>
              <SectionHead
                label="Where services are missing"
                title="Some barangays have none inside their borders"
                text="A barangay counts when no published facility of that type lies inside its boundary."
              />
              {topGap && topGap.value > 0 ? (
                <p className="mt-8 border-l-2 border-coral-500 pl-4">
                  <span className="tabular block font-display text-4xl font-semibold text-ink">{formatNumber(topGap.value)}</span>
                  <span className="mt-1 block text-sm text-stone-600">barangays have no {topGap.label.toLowerCase()} inside</span>
                </p>
              ) : null}
            </Reveal>
            <Reveal delay={80}>
              <ChartFrame
                title="Barangays without the service"
                subtitle="No mapped facility of the type within the boundary"
                table={
                  <DataTable
                    rows={gaps}
                    rowKey={(r) => r.label}
                    columns={[
                      { key: 'label', header: 'Facility type' },
                      { key: 'value', header: 'Barangays without', align: 'right', render: (r) => formatNumber(r.value) },
                    ]}
                  />
                }
              >
                <BarListChart data={gaps} valueLabel="Barangays without" labelWidth={170} />
              </ChartFrame>
            </Reveal>
          </div>
        </section>
      ) : null}

      {/* --------------------------------------------------------- closing */}
      <section className="bg-brand-900 text-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-8 px-4 py-16 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:py-20">
          <div className="max-w-xl">
            <h2 className="text-3xl font-semibold leading-tight sm:text-4xl">Plan with the map, not guesswork.</h2>
            <p className="mt-3 text-white/70">LGU teams import data, measure access and print reports in one place.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/explore" size="lg" className="bg-sun-400 text-brand-950 hover:bg-sun-300">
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

function Step({ n, title, href, cta, children }: { n: string; title: string; href: string; cta: string; children: ReactNode }) {
  return (
    <li className="flex flex-col bg-white p-6 sm:p-8">
      <span className="tabular font-display text-sm font-semibold text-brand-600">{n}</span>
      <h3 className="mt-3 text-xl font-semibold text-ink">{title}</h3>
      <div className="mt-2 text-[15px] leading-relaxed text-stone-600">{children}</div>
      <Link href={href} className="-mb-2 mt-auto inline-flex self-start pb-2 pt-8 text-sm font-semibold text-brand-700 hover:text-brand-800 hover:underline">
        {cta} →
      </Link>
    </li>
  );
}

function Figure({ value, label }: { value: string; label: string }) {
  return (
    <p className="mt-5">
      <span className="tabular block font-display text-3xl font-semibold text-ink">{value}</span>
      <span className="mt-0.5 block text-sm text-stone-500">{label}</span>
    </p>
  );
}
