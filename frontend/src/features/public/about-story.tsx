'use client';

import { ArrowRight, ChevronDown } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { AccessStep } from '@/components/access/access-picture';
import { CoastEdge } from '@/components/decor/coast-edge';
import { InfoTip } from '@/components/ui/info-tip';
import { formatDistance, formatNumber } from '@/lib/format';

const AccessPicture = dynamic(() => import('@/components/access/access-picture'), { ssr: false });

/** The numbers in the text, worked out on the server from the data of the picture. */
export interface AccessFacts {
  code: string;
  place: string;
  date: string;
  censusYear: number;
  radiusKm: number;
  barangays: number;
  within: number;
  /** Share of the people who live in these barangays, 0 to 1. */
  share: number;
  sharedBy: number;
  across: number;
  rows: { name: string; city: string; hospital: string; m: number }[];
}

const STEPS: AccessStep[] = ['lines', 'reach', 'shared', 'straight'];
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

/**
 * How access is measured, told on one real island that stays in view while the text goes by: each passage changes what
 * the picture shows. On wide screens the text lies on the sea beside the island, on others it passes below the picture.
 */
export function AboutStory({ facts }: { facts: AccessFacts }) {
  const texts = useRef<(HTMLDivElement | null)[]>([]);
  const [step, setStep] = useState<AccessStep>('lines');

  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      // A passage takes over once its first line has come up to here.
      const line = window.innerHeight * (window.innerWidth >= 1024 ? 0.68 : 0.84);
      let now = 0;
      texts.current.forEach((el, i) => {
        if (el && el.getBoundingClientRect().top < line) now = i;
      });
      setStep(STEPS[now]);
    };
    const queue = () => {
      frame ||= requestAnimationFrame(read);
    };
    read();
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', queue);
      window.removeEventListener('resize', queue);
    };
  }, []);

  const passage = (i: number, title: string, children: ReactNode) => (
    <div className="flex min-h-[58svh] flex-col px-4 pt-7 sm:px-6 lg:min-h-[94dvh] lg:justify-center lg:pt-0 print:min-h-0">
      <div
        ref={(el) => {
          texts.current[i] = el;
        }}
        className="pointer-events-auto max-w-md"
      >
        <h2 className="text-balance text-[26px] font-semibold leading-[1.12] text-ink lg:text-4xl lg:leading-[1.1]">{title}</h2>
        <div className="mt-3 text-[16px] leading-relaxed text-stone-600 lg:mt-4 lg:text-[17px]">{children}</div>
      </div>
    </div>
  );

  return (
    <section data-sea="" className="relative lg:grid lg:grid-cols-[minmax(0,1fr)]">
      <div className="pointer-events-none relative z-10 mx-auto w-full max-w-7xl px-4 pt-[104px] sm:px-6 lg:min-h-dvh lg:pt-[22dvh] lg:[grid-area:1/1]">
        <div className="pointer-events-auto max-w-md max-lg:max-w-2xl">
          <h1 className="text-balance text-[min(9.4vw,56px)] font-semibold leading-[1.04] tracking-[-0.03em] text-ink">Where services are, and who can reach them.</h1>
          <p className="mt-4 text-[17px] leading-relaxed text-stone-600 sm:text-lg sm:leading-relaxed">
            GeoBayan is a GIS decision-support tool that helps LGUs find communities that may be underserved. This is how it measures, shown on one real island.
          </p>
        </div>
      </div>

      {/* This box is there before the picture has loaded, so the text does not move. On small screens the text passes
          behind it, so there it is not see-through. */}
      <div className="sticky top-16 z-20 mt-6 h-[46svh] min-h-[300px] bg-[var(--sea-now,var(--color-sea))] lg:top-0 lg:z-0 lg:mt-0 lg:h-dvh lg:self-start lg:bg-transparent lg:[grid-area:1/1/3/2] [@media(max-height:520px)_and_(max-width:1023px)]:relative [@media(max-height:520px)_and_(max-width:1023px)]:top-0 [@media(max-height:520px)_and_(max-width:1023px)]:h-[92svh] print:relative print:top-0">
        <AccessPicture step={step} />
      </div>

      <div className="pointer-events-none relative z-10 mx-auto w-full max-w-7xl pb-[clamp(110px,14vw,250px)] lg:[grid-area:2/1]">
        {passage(
          0,
          'One line from every barangay',
          <p>
            For each barangay we measure the straight-line distance from a point inside it to the nearest operational facility of a type. Here it is the nearest hospital, for the {facts.barangays} barangays of{' '}
            {facts.place}.
          </p>,
        )}
        {passage(
          1,
          'How far is too far?',
          <>
            <p>
              Every type of facility has a service radius, {facts.radiusKm}&nbsp;km for a hospital. {facts.within} of the {facts.barangays} barangays have one within that distance, and {Math.round(facts.share * 100)}% of the
              people live there.
            </p>
            <DistanceTable facts={facts} />
          </>,
        )}
        {passage(
          2,
          'A hospital is shared',
          <p>
            {formatNumber(facts.sharedBy)} people live within {facts.radiusKm}&nbsp;km of the hospital in Nueva Valencia. GeoBayan divides each facility among everyone in reach, then adds up what every barangay gets.
            <InfoTip label="About this method">
              The two-step floating catchment area method (2SFCA) of Luo and Wang, 2003. People outside the area count as well. The result is compared with a planning threshold, for types that have one.
            </InfoTip>
          </p>,
        )}
        {passage(
          3,
          'What a straight line misses',
          <>
            <p>
              Roads, rivers, hills and the sea. {WORDS[facts.across] ?? facts.across} barangays here have their nearest hospital on another island. The line is short, but the real trip takes a boat.
            </p>
            <Link href={`/explore?area=${facts.code}&highlight=health`} className="group mt-4 inline-flex items-center gap-1.5 py-1 text-[15px] font-semibold text-ink underline-offset-4 hover:underline">
              {facts.place} on the map
              <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </>,
        )}
      </div>
      <CoastEdge className="z-20" />
    </section>
  );
}

/** The numbers behind the dots. */
function DistanceTable({ facts }: { facts: AccessFacts }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-4">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="-mx-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[15px] font-semibold text-ink hover:bg-ink/[0.06] focus-visible:outline-2 focus-visible:outline-brand-400 dark:hover:bg-white/[0.07]"
      >
        {open ? 'Hide' : 'See'} all {facts.barangays} distances
        <ChevronDown aria-hidden className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open ? (
        <div className="mt-2 max-h-[min(44dvh,340px)] overflow-y-auto overscroll-contain rounded-xl bg-surface ring-1 ring-sand-200" tabIndex={0} role="region" aria-label="Distances to the nearest hospital">
          <table className="tabular w-full text-left text-[13px] leading-snug">
            <caption className="px-3.5 pb-1 pt-3 text-left text-xs leading-relaxed text-stone-500">
              Published data of {facts.date}, {facts.censusYear} census
            </caption>
            <thead className="sticky top-0 bg-surface text-stone-500">
              <tr className="border-b border-sand-200">
                <th scope="col" className="px-3.5 py-2 font-medium">
                  Barangay
                </th>
                <th scope="col" className="px-2 py-2 font-medium">
                  Nearest hospital
                </th>
                <th scope="col" className="px-3.5 py-2 text-right font-medium">
                  Distance
                </th>
              </tr>
            </thead>
            <tbody className="text-stone-700">
              {facts.rows.map((row) => (
                <tr key={`${row.name}-${row.city}`} className="border-b border-sand-100 align-top last:border-0">
                  <th scope="row" className="px-3.5 py-2 font-semibold text-ink">
                    {row.name}
                    <span className="block font-normal text-stone-500">{row.city}</span>
                  </th>
                  <td className="px-2 py-2">{row.hospital}</td>
                  <td className="whitespace-nowrap px-3.5 py-2 text-right">{formatDistance(row.m)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
