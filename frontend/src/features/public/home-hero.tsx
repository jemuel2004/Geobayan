'use client';

import clsx from 'clsx';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { AnnouncementChip } from '@/components/layout/public-banners';
import type { Frame, Pose } from '@/components/relief/scene';
import { formatNumber } from '@/lib/format';
import type { Category, Group } from '@/lib/types';
import { HeroSearch } from './hero-search';

const ReliefMap = dynamic(() => import('@/components/relief/relief-map'), { ssr: false });

/** Beside the text on wide screens, the whole canvas on phones. */
const frame = (w: number, h: number): Frame =>
  w >= 1024 ? { x: w * 0.49, y: 92, width: Math.min(w * 0.47, 900), height: h - 136 } : { x: 18, y: 26, width: w - 36, height: h - 54 };

const FROM_THE_SOUTH: Pose = { azimuth: -10, pitch: 47 };
const FROM_THE_EAST: Pose = { azimuth: 22, pitch: 53 };

const ALL = 'facilities';

/**
 * The opening of the home page. One 3D model of the country (real counts, see components/relief) stays in view behind
 * two steps: the question with its search field, and the types of service; choosing a type changes the columns. On
 * phones the model stands between the two.
 */
export function HomeHero({ categories, groups }: { categories: Category[]; groups: Group[] }) {
  const [type, setType] = useState(ALL);
  const [second, setSecond] = useState(false);
  const types = useRef<HTMLDivElement>(null);

  // The viewpoint moves on when the second step reaches the middle of the screen.
  useEffect(() => {
    if (!types.current) return;
    const sight = new IntersectionObserver(([entry]) => setSecond(entry.isIntersecting), { rootMargin: '-50% 0px -50% 0px' });
    sight.observe(types.current);
    return () => sight.disconnect();
  }, []);

  const group = groups.find((g) => g.code === type);
  const unit = group ? `${group.name.toLowerCase()} facilities` : 'facilities';

  return (
    <section data-sea="" className="group/hero relative lg:grid">
      <div className="pointer-events-none relative z-10 flex items-center lg:col-start-1 lg:row-start-1 lg:min-h-dvh">
        <div className="mx-auto w-full max-w-7xl px-4 pb-2 pt-28 sm:px-6 lg:pb-16">
          <div className="pointer-events-auto max-w-xl lg:max-w-[47%]">
            <AnnouncementChip />
            <p className="text-sm font-semibold text-brand-700 dark:text-sun-300">Para sa bawat barangay</p>
            <h1 className="mt-4 text-[min(9.9vw,60px)] font-semibold leading-[1.02] tracking-[-0.03em] text-ink lg:text-[52px] xl:text-[64px]">
              Know what’s near.
              <br />
              <span className="text-brand-600 dark:text-sun-300">See what’s missing.</span>
            </h1>
            <p className="mt-5 max-w-[25rem] text-lg leading-relaxed text-stone-600 sm:mt-6">
              Health centers, schools and other public services, mapped for every community and open for anyone to check.
            </p>
            <HeroSearch className="mt-8 max-w-lg" />
            <div className="mt-5 flex flex-wrap gap-x-7 gap-y-2 text-sm font-semibold">
              <Link href="/explore" className="-my-2 py-2 text-ink underline-offset-4 hover:underline">
                Open the map →
              </Link>
              <Link href="/statistics" className="-my-2 py-2 text-stone-600 underline-offset-4 hover:text-ink hover:underline">
                Compare areas
              </Link>
              <Link href="/data" className="-my-2 py-2 text-stone-600 underline-offset-4 hover:text-ink hover:underline">
                Open data
              </Link>
            </div>
          </div>
        </div>
      </div>

      <div className="relative h-[min(118vw,76svh)] min-h-80 has-[[data-failed]]:hidden lg:sticky lg:top-0 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:h-dvh lg:min-h-[560px]">
        <ReliefMap metric={type} unit={unit} frame={frame} pose={second ? FROM_THE_EAST : FROM_THE_SOUTH} className="inset-0" />
      </div>

      <div ref={types} className="pointer-events-none relative z-10 flex items-center lg:col-start-1 lg:row-start-2 lg:min-h-dvh">
        <div className="mx-auto w-full max-w-7xl px-4 pb-10 pt-2 sm:px-6 lg:py-24">
          <div className="pointer-events-auto max-w-xl lg:max-w-[42%]">
            <h2 className="text-balance text-3xl font-semibold leading-[1.1] text-ink sm:text-4xl">
              <span className="group-has-[[data-failed]]/hero:hidden">Every column is a place. Choose what it counts.</span>
              {/* In a browser that cannot draw the model. */}
              <span className="hidden group-has-[[data-failed]]/hero:inline">What is mapped, by type of service.</span>
            </h2>
            <ServiceTypes categories={categories} groups={groups} value={type} onChange={setType} />
          </div>
        </div>
      </div>
    </section>
  );
}

/** The types of service with their totals: a list beside the model, or a row of chips under it on phones. */
function ServiceTypes({ categories, groups, value, onChange }: { categories: Category[]; groups: Group[]; value: string; onChange: (code: string) => void }) {
  const inGroup = (code: string) => categories.filter((c) => code === ALL || c.groupCode === code);
  const total = (code: string) => inGroup(code).reduce((sum, c) => sum + (c.facilityCount ?? 0), 0);
  const rows = [{ code: ALL, name: 'All services' }, ...groups.filter((g) => total(g.code) > 0)].map((g) => ({ ...g, total: total(g.code) }));
  const loaded = groups.length > 0;

  const detail = (code: string) => (
    <>
      <span className="block text-sm leading-relaxed text-stone-600">
        {code === ALL
          ? `${categories.length} kinds of facilities in ${rows.length - 1} types of service.`
          : inGroup(code)
              .sort((a, b) => (b.facilityCount ?? 0) - (a.facilityCount ?? 0))
              .map((c, i) => (
                <span key={c.code} className="whitespace-nowrap">
                  {i ? <span className="mx-1.5 text-stone-400">·</span> : null}
                  <span className="whitespace-normal">
                    {c.name} <span className="tabular font-semibold text-ink">{formatNumber(c.facilityCount ?? 0)}</span>
                  </span>
                </span>
              ))}
      </span>
      <Link
        href={code === ALL ? '/explore' : `/explore?highlight=${code}`}
        className="mt-1 inline-block py-1 text-sm font-semibold text-brand-700 underline-offset-4 hover:underline dark:text-sun-300"
      >
        See them on the map →
      </Link>
    </>
  );

  return (
    <>
      <ul
        aria-label="Type of service"
        className="-mx-4 mt-6 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:mx-0 lg:mt-8 lg:block lg:overflow-visible lg:border-t lg:border-ink/10 lg:p-0 [&::-webkit-scrollbar]:hidden"
      >
        {loaded
          ? rows.map((row) => {
              const on = row.code === value;
              return (
                <li key={row.code} className="shrink-0 lg:border-b lg:border-ink/10">
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={(e) => {
                      onChange(row.code);
                      e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
                    }}
                    className={clsx(
                      'group inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors lg:flex lg:w-full lg:rounded-none lg:px-0 lg:text-[17px]',
                      on
                        ? 'bg-ink text-white lg:bg-transparent lg:text-ink'
                        : 'bg-surface/80 text-stone-600 ring-1 ring-inset ring-ink/10 hover:text-ink lg:bg-transparent lg:ring-0',
                    )}
                  >
                    {/* A column of the model, at full height for the chosen type. */}
                    <span aria-hidden className="hidden h-5 w-2 items-end lg:flex">
                      <span
                        className={clsx(
                          'w-full rounded-t-[2px] transition-[height,background-color] duration-500 ease-(--ease-out-soft)',
                          on ? 'h-full bg-brand-600 dark:bg-sun-300' : 'h-0 bg-stone-400 group-hover:h-2',
                        )}
                      />
                    </span>
                    <span className="lg:ml-1.5">{row.name}</span>
                    <span className={clsx('tabular font-medium lg:ml-auto lg:font-semibold', on ? 'text-white/70 lg:text-ink' : 'text-stone-500 lg:text-stone-600')}>
                      {formatNumber(row.total)}
                    </span>
                  </button>
                  <div
                    className={clsx('hidden transition-[grid-template-rows,opacity] duration-500 ease-(--ease-out-soft) lg:grid', on ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}
                    inert={!on}
                  >
                    <div className="overflow-hidden">
                      <div className="pb-3 pl-[22px]">{detail(row.code)}</div>
                    </div>
                  </div>
                </li>
              );
            })
          : Array.from({ length: 9 }, (_, i) => (
              <li key={i} aria-hidden className="h-11 w-32 shrink-0 rounded-full bg-ink/5 lg:w-auto lg:rounded-none lg:border-b lg:border-ink/10 lg:bg-transparent" />
            ))}
      </ul>
      {loaded ? (
        <div key={value} className="mt-4 min-h-[76px] animate-fade-in lg:hidden">
          {detail(value)}
        </div>
      ) : null}
    </>
  );
}
