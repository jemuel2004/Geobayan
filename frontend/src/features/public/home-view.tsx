'use client';

import clsx from 'clsx';
import {
  ArrowRight,
  ChartColumn,
  ChevronDown,
  Database,
  FileCheck2,
  LogIn,
  Map as MapIcon,
  MapPinned,
  MousePointerClick,
  Navigation,
  Radar,
  ScanSearch,
  TriangleAlert,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { BarListChart } from '@/components/charts/bar-list-chart';
import { ChartFrame } from '@/components/charts/chart-frame';
import { TopoLines } from '@/components/decor/topo-lines';
import { AnnouncementChip } from '@/components/layout/public-banners';
import { CountUp } from '@/components/motion/count-up';
import { Reveal } from '@/components/motion/reveal';
import { ButtonLink } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Alert } from '@/components/ui/feedback';
import { IconTile, type Accent } from '@/components/ui/icon-tile';
import { useApi } from '@/lib/api';
import { formatCompact, formatNumber } from '@/lib/format';
import { useCategories } from '@/lib/hooks';
import type { Overview } from '@/lib/types';
import { HeroSearch } from './hero-search';
import { HeroVisual } from './hero-visual';
import { ServiceExplorer } from './service-explorer';

function SectionHead({ eyebrow, title, center = false }: { eyebrow: string; title: ReactNode; center?: boolean }) {
  return (
    <div className={clsx(center && 'text-center')}>
      <Reveal>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-coral-600">{eyebrow}</p>
      </Reveal>
      <Reveal delay={80}>
        <h2 className={clsx('mt-3 max-w-2xl text-3xl font-semibold leading-tight text-ink sm:text-[40px]', center && 'mx-auto')}>{title}</h2>
      </Reveal>
    </div>
  );
}

export function HomeView() {
  const { data, error } = useApi<{ data: Overview }>('/public/summary');
  const { data: datasets } = useApi<{ data: unknown[] }>('/public/datasets');
  const { categories, groups } = useCategories(true);
  const o = data?.data;

  const groupTotal = (code: string) => (o ? o.byCategory.filter((c) => c.groupCode === code).reduce((s, c) => s + c.count, 0) : null);
  const gaps = (o?.barangaysWithout ?? []).map((b) => ({ label: b.name, value: b.barangays })).sort((a, b) => b.value - a.value);
  const topGap = gaps[0];

  const stats: { label: string; value: number | null | undefined; format?: (n: number) => string; icon: ReactNode; accent: Accent }[] = [
    { label: 'Facilities mapped', value: o?.totals.facilities, icon: <MapPinned />, accent: 'coral' },
    { label: 'Barangays', value: o?.totals.barangays, icon: <MapIcon />, accent: 'ocean' },
    { label: 'Residents', value: o?.totals.population, format: formatCompact, icon: <Users />, accent: 'sun' },
    { label: 'Open datasets', value: datasets ? datasets.data.length : undefined, icon: <Database />, accent: 'ube' },
  ];

  return (
    <div>
      {/* ------------------------------------------------------------ hero */}
      <section className="relative bg-brand-950 pb-32 text-white">
        <div aria-hidden className="absolute inset-0 overflow-hidden">
          <div className="absolute -left-40 top-16 size-[520px] rounded-full bg-brand-500/30 blur-3xl" />
          <div className="absolute -right-24 bottom-10 size-[460px] rounded-full bg-ube-500/20 blur-3xl" />
          <div className="absolute left-1/2 top-1/3 size-[300px] rounded-full bg-sun-400/10 blur-3xl" />
          <TopoLines
            className="absolute inset-0 h-full w-full text-white/[0.08]"
            centers={[
              { x: 980, y: 230, seed: 1.3 },
              { x: 160, y: 720, seed: 4.1 },
            ]}
            rings={11}
          />
          <svg className="absolute inset-x-0 -bottom-px h-16 w-full text-plane sm:h-24" viewBox="0 0 1440 96" preserveAspectRatio="none">
            <path d="M0 96V52C200 20 420 4 720 24s540 52 720 20v52Z" fill="currentColor" />
          </svg>
        </div>

        <div className="relative z-20 mx-auto grid min-h-[calc(100svh-8rem)] max-w-7xl items-center gap-12 px-4 pt-28 sm:px-6 lg:grid-cols-[1.08fr_1fr] lg:pt-32">
          <div>
            <Reveal>
              <AnnouncementChip />
            </Reveal>
            <Reveal delay={60}>
              <p className="mt-6 inline-flex items-center gap-3 text-xs font-bold uppercase tracking-[0.24em] text-sun-300">
                <span aria-hidden className="h-px w-8 bg-sun-300/70" />
                Para sa bawat barangay
              </p>
            </Reveal>
            <Reveal as="h1" delay={120} className="mt-4 text-[44px] font-semibold leading-[0.98] sm:text-6xl xl:text-[66px]">
              Know what&apos;s near.
              <br />
              <span className="text-gradient">See what&apos;s missing.</span>
            </Reveal>
            <Reveal delay={200}>
              <p className="mt-6 max-w-md text-lg text-white/65">Health centers, schools and safe places, mapped for every community.</p>
            </Reveal>
            <Reveal delay={260} className="relative z-30">
              <HeroSearch />
            </Reveal>
            <Reveal delay={320}>
              <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                <Link href="/explore" className="group inline-flex items-center gap-2 font-semibold text-white transition hover:text-sun-300">
                  <MapIcon className="size-4" aria-hidden /> Open the map
                  <ArrowRight className="size-4 transition group-hover:translate-x-0.5" aria-hidden />
                </Link>
                <Link href="/statistics" className="inline-flex items-center gap-2 font-semibold text-white/70 transition hover:text-white">
                  <ChartColumn className="size-4" aria-hidden /> Compare areas
                </Link>
              </div>
            </Reveal>
          </div>
          <Reveal variant="zoom" delay={200} className="hidden lg:block">
            <HeroVisual health={groupTotal('health')} schools={groupTotal('education')} />
          </Reveal>
        </div>

        <a
          href="#overview"
          className="absolute bottom-24 left-1/2 z-20 hidden -translate-x-1/2 flex-col items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-white/45 transition hover:text-white lg:flex"
        >
          Scroll
          <ChevronDown className="size-4 animate-bounce" aria-hidden />
        </a>
      </section>

      {/* ------------------------------------------------------ key figures */}
      <section id="overview" aria-label="Key figures" className="relative z-10 mx-auto -mt-24 max-w-6xl scroll-mt-28 px-4 sm:px-6">
        <Reveal>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-3xl bg-sand-200 shadow-lift ring-1 ring-stone-200/70 lg:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="flex items-center gap-4 bg-white p-5 sm:p-6">
                <IconTile icon={s.icon} accent={s.accent} size="lg" className="hidden sm:inline-flex" />
                <div className="min-w-0">
                  <p className="font-display text-2xl font-semibold text-ink sm:text-[30px] sm:leading-9">
                    <CountUp value={s.value} format={s.format} />
                  </p>
                  <p className="text-sm text-stone-500">{s.label}</p>
                </div>
              </div>
            ))}
          </div>
        </Reveal>
        {error ? (
          <Alert tone={error.status === 503 ? 'warning' : 'danger'} className="mt-4">
            {error.status === 503 ? 'The public portal is currently unavailable.' : `Could not load figures: ${error.message}`}
          </Alert>
        ) : null}
      </section>

      {/* ------------------------------------------------------------ bento */}
      <section className="mx-auto max-w-7xl px-4 py-24 sm:px-6">
        <SectionHead eyebrow="What you can do" title="One map, three quick answers" />
        <div className="mt-12 grid gap-5 lg:grid-cols-3 lg:grid-rows-2">
          <Reveal className="lg:col-span-2 lg:row-span-2">
            <Link
              href="/explore"
              className="group relative flex h-full min-h-[360px] flex-col justify-end overflow-hidden rounded-3xl bg-gradient-to-br from-brand-700 to-brand-950 p-7 text-white shadow-lift sm:p-9"
            >
              <NearestIllustration />
              <div className="relative max-w-sm">
                <IconTile icon={<Navigation />} accent="sun" size="lg" solid />
                <h3 className="mt-5 text-2xl font-semibold sm:text-3xl">Find the nearest service</h3>
                <p className="mt-2 text-white/65">Use your location or tap the map. We list what&apos;s closest.</p>
                <span className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-sun-300">
                  Try it on the map <ArrowRight className="size-4 transition group-hover:translate-x-1" aria-hidden />
                </span>
              </div>
            </Link>
          </Reveal>
          <Reveal delay={120}>
            <BentoTile
              href="/statistics"
              icon={<ChartColumn />}
              accent="coral"
              title="Compare areas"
              text="Facilities per 10,000 residents, region to barangay."
              tint="from-coral-50 to-white"
            />
          </Reveal>
          <Reveal delay={220}>
            <BentoTile
              href="/data"
              icon={<FileCheck2 />}
              accent="ube"
              title="Open data"
              text="Every dataset with its source, license and date."
              tint="from-ube-50 to-white"
            />
          </Reveal>
        </div>
      </section>

      {/* ------------------------------------------------- service explorer */}
      <section className="relative overflow-hidden bg-sand-100/80 py-24">
        <div aria-hidden className="absolute inset-0 bg-dots opacity-70 [mask-image:linear-gradient(to_bottom,black,transparent)]" />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
          <SectionHead eyebrow="On the map" title="Pick a service to see what's mapped" />
          <Reveal className="mt-10">
            {groups.length ? <ServiceExplorer categories={categories} groups={groups} /> : <div className="h-72 rounded-3xl bg-white/60" />}
          </Reveal>
        </div>
      </section>

      {/* ------------------------------------------------------ how it works */}
      <section className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
        <SectionHead eyebrow="How it works" title="From a place to a plan" center />
        <ol className="relative mt-14 grid gap-12 md:grid-cols-3 md:gap-6">
          <li aria-hidden className="absolute left-[17%] right-[17%] top-8 hidden border-t-2 border-dashed border-brand-200 md:block" />
          {[
            { icon: <MousePointerClick />, title: 'Pick a place', text: 'Search a barangay or tap it on the map.' },
            { icon: <Radar />, title: "See what's around", text: 'Nearby facilities and how far they are.' },
            { icon: <ScanSearch />, title: 'Spot the gaps', text: 'Places with no service close by stand out.' },
          ].map((s, i) => (
            <Reveal as="li" key={s.title} delay={i * 140} className="relative text-center">
              <span className="relative mx-auto flex size-16 items-center justify-center rounded-2xl bg-white text-brand-600 shadow-soft ring-1 ring-stone-200/80 [&_svg]:size-7">
                {s.icon}
                <span className="absolute -right-2 -top-2 flex size-6 items-center justify-center rounded-full bg-coral-500 text-xs font-bold text-white ring-4 ring-plane">
                  {i + 1}
                </span>
              </span>
              <h3 className="mt-5 text-lg font-semibold text-ink">{s.title}</h3>
              <p className="mx-auto mt-1.5 max-w-[15rem] text-sm text-stone-500">{s.text}</p>
            </Reveal>
          ))}
        </ol>
      </section>

      {/* -------------------------------------------------------------- gaps */}
      {gaps.length ? (
        <section className="mx-auto max-w-7xl px-4 pb-24 sm:px-6">
          <div className="grid items-center gap-10 lg:grid-cols-[0.85fr_1.15fr] lg:gap-14">
            <div>
              <SectionHead eyebrow="Where services are missing" title="Some barangays have none inside their borders" />
              {topGap ? (
                <Reveal delay={160}>
                  <div className="mt-8 inline-flex items-center gap-4 rounded-2xl bg-white p-4 pr-6 shadow-soft ring-1 ring-stone-200/80">
                    <IconTile icon={<TriangleAlert />} accent="coral" size="lg" />
                    <div>
                      <p className="font-display text-3xl font-semibold text-ink">
                        <CountUp value={topGap.value} />
                      </p>
                      <p className="text-sm text-stone-500">barangays with no {topGap.label.toLowerCase()} inside</p>
                    </div>
                  </div>
                </Reveal>
              ) : null}
            </div>
            <Reveal variant="right" delay={120}>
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

      {/* --------------------------------------------------------------- CTA */}
      <section className="px-4 pb-24 sm:px-6">
        <Reveal variant="zoom">
          <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[2rem] bg-gradient-to-br from-brand-600 via-brand-800 to-brand-950 px-6 py-16 text-center text-white shadow-lift sm:px-12">
            <TopoLines className="absolute inset-0 h-full w-full text-white/[0.09]" animate={false} centers={[{ x: 1050, y: 120, seed: 2.2 }]} />
            <div aria-hidden className="absolute -bottom-24 -left-10 size-72 rounded-full bg-ube-400/25 blur-3xl" />
            <div className="relative">
              <h2 className="text-3xl font-semibold sm:text-[44px] sm:leading-tight">
                Plan with the map, <span className="text-gradient">not guesswork.</span>
              </h2>
              <p className="mx-auto mt-4 max-w-md text-white/65">LGU teams import data, measure access and print reports in one place.</p>
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <ButtonLink href="/explore" size="lg" className="bg-sun-400 text-brand-950 shadow-lg shadow-sun-600/20 hover:bg-sun-300" icon={<MapIcon className="size-5" />}>
                  Explore the map
                </ButtonLink>
                <ButtonLink href="/login" size="lg" variant="light" icon={<LogIn className="size-5" />}>
                  LGU sign in
                </ButtonLink>
              </div>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  );
}

function BentoTile({ href, icon, accent, title, text, tint }: { href: string; icon: ReactNode; accent: Accent; title: string; text: string; tint: string }) {
  return (
    <Link
      href={href}
      className={clsx(
        'group relative flex h-full min-h-[170px] flex-col justify-between overflow-hidden rounded-3xl bg-gradient-to-br p-7 shadow-soft ring-1 ring-stone-200/80 transition duration-300 hover:-translate-y-1 hover:shadow-lift',
        tint,
      )}
    >
      <div className="flex items-start justify-between">
        <IconTile icon={icon} accent={accent} size="lg" solid />
        <span className="flex size-9 items-center justify-center rounded-full bg-white text-stone-400 ring-1 ring-stone-200 transition group-hover:bg-ink group-hover:text-white">
          <ArrowRight className="size-4 -rotate-45 transition group-hover:rotate-0" aria-hidden />
        </span>
      </div>
      <div className="mt-6">
        <h3 className="text-xl font-semibold text-ink">{title}</h3>
        <p className="mt-1 text-sm text-stone-500">{text}</p>
      </div>
    </Link>
  );
}

/** Radar rings around a resident with services at increasing distance. */
function NearestIllustration() {
  // Services sit on the rings (radius in % of the ring box, angle 0° = east, 90° = south).
  const spots = [
    { ring: 0.48, angle: 160, label: '350 m', color: 'bg-coral-400' },
    { ring: 0.74, angle: 75, label: '1.2 km', color: 'bg-leaf-300' },
    { ring: 1, angle: 122, label: '2.4 km', color: 'bg-ube-300' },
  ];
  return (
    <div aria-hidden className="absolute inset-0">
      <div className="absolute right-[-12%] top-[-30%] aspect-square w-[85%] sm:right-[-4%] sm:w-[62%]">
        {[1, 0.74, 0.48, 0.24].map((s) => (
          <span
            key={s}
            className="absolute rounded-full border border-dashed border-white/20"
            style={{ inset: `${((1 - s) / 2) * 100}%` }}
          />
        ))}
        <span className="absolute left-1/2 top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-sun-400 ring-4 ring-sun-400/25" />
        <span className="absolute left-1/2 top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-sun-400 animate-ping-slow" />
        {spots.map((p, i) => {
          const r = p.ring * 50;
          const rad = (p.angle * Math.PI) / 180;
          return (
            <span
              key={p.label}
              className="absolute flex -translate-x-1.5 -translate-y-1/2 items-center gap-2"
              style={{ left: `${50 + r * Math.cos(rad)}%`, top: `${50 + r * Math.sin(rad)}%` }}
            >
              <span className={clsx('size-3 shrink-0 rounded-full ring-[3px] ring-white/80', p.color)} />
              <span
                className="animate-float whitespace-nowrap rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-white/85 ring-1 ring-white/15 backdrop-blur"
                style={{ animationDelay: `${i * 0.8}s` }}
              >
                {p.label}
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
}
