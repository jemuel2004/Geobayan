'use client';

import clsx from 'clsx';
import { useState } from 'react';
import { NeedBadge } from '@/components/ui/badge';
import { Slider } from '@/components/ui/field';
import type { NeedClass } from '@/lib/types';

// The defaults of the analysis (backend/src/modules/settings/settings.service.ts and gaps/scoring.ts). An LGU can set its
// own; the results in the admin portal show the ones they used.
const WEIGHTS = { distance: 0.45, supply: 0.35, people: 0.2 };
const LIMITS = { moderate: 0.35, high: 0.6 };
const RADIUS_KM = 10;

type Part = keyof typeof WEIGHTS;

const RANGES: { need: NeedClass; label: string; from: number; to: number }[] = [
  { need: 'low', label: 'Low need', from: 0, to: LIMITS.moderate },
  { need: 'moderate', label: 'Moderate need', from: LIMITS.moderate, to: LIMITS.high },
  { need: 'high', label: 'High need', from: LIMITS.high, to: 1 },
];

/** From dark to light by day, the other way round at night: one hue, because the three are parts of one score. */
const TONE: Record<Part, string> = {
  distance: 'bg-[#0d434c] dark:bg-[#c9efea]',
  supply: 'bg-[#18838f] dark:bg-[#6fc1c7]',
  people: 'bg-[#74b5bb] dark:bg-[#2b8d98]',
};

/**
 * The Underserved Index of a made-up barangay, worked out as the analysis does it: three sliders, three parts, one score.
 */
export function ScoreExample() {
  const [km, setKm] = useState(13);
  const [supply, setSupply] = useState(40);
  const [rank, setRank] = useState(70);
  const [active, setActive] = useState<Part | null>(null);

  // Twice the service radius or more counts as 1; supply that meets the threshold counts as 0.
  const parts: Record<Part, number> = {
    distance: (WEIGHTS.distance * Math.min(km / RADIUS_KM, 2)) / 2,
    supply: WEIGHTS.supply * (1 - Math.min(supply / 100, 1)),
    people: (WEIGHTS.people * rank) / 100,
  };
  const score = parts.distance + parts.supply + parts.people;
  const need = [...RANGES].reverse().find((r) => score >= r.from)!.need;

  const sliders: { part: Part; title: string; value: string; note: string; min: number; max: number; step: number; now: number; set: (v: number) => void }[] = [
    { part: 'distance', title: 'Distance', value: `${km}\u00a0km to the nearest hospital`, note: `The service radius is ${RADIUS_KM}\u00a0km`, min: 0, max: 20, step: 0.5, now: km, set: setKm },
    { part: 'supply', title: 'Supply', value: `${supply}% of the planning threshold`, note: 'What is left for each person after sharing', min: 0, max: 100, step: 5, now: supply, set: setSupply },
    { part: 'people', title: 'People', value: `Larger than ${rank}% of the barangays`, note: 'The more people, the more urgent', min: 0, max: 100, step: 5, now: rank, set: setRank },
  ];

  return (
    <div>
      <output aria-live="polite" className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="tabular font-display text-[64px] font-semibold leading-none tracking-[-0.03em] text-ink sm:text-[84px]">{score.toFixed(2)}</span>
        <NeedBadge need={need} />
      </output>

      <div aria-hidden className="mt-6">
        <div className="flex h-7 gap-[3px] rounded-[5px] bg-sand-200 dark:bg-white/[0.07]">
          {sliders.map(({ part }, i) => (
            <span
              key={part}
              className={clsx('h-full transition-[width,opacity] duration-200 ease-out', TONE[part], i === 0 && 'rounded-l-[5px]', i === 2 && 'rounded-r-[5px]', active && active !== part && 'opacity-40')}
              style={{ width: `calc(${parts[part] * 100}% - 3px)` }}
            />
          ))}
        </div>
        <div className="relative mt-2 h-11">
          {RANGES.map((r) => (
            <div key={r.need} className={clsx('absolute inset-y-0 border-l pl-2', r.from ? 'border-stone-400' : 'border-transparent !pl-0')} style={{ left: `${r.from * 100}%`, width: `${(r.to - r.from) * 100}%` }}>
              <p className={clsx('tabular text-[13px] leading-tight', r.need === need ? 'text-stone-700' : 'text-stone-500')}>{r.from}</p>
              <p className={clsx('text-[13px] leading-tight sm:text-sm', r.need === need ? 'font-semibold text-ink' : 'text-stone-500')}>{r.label}</p>
            </div>
          ))}
          <p className="tabular absolute right-0 top-0 text-[13px] leading-tight text-stone-500">1</p>
        </div>
      </div>

      <div className="mt-8 grid gap-x-12 gap-y-6 md:grid-cols-3">
        {sliders.map((s) => (
          <div key={s.part} onPointerEnter={() => setActive(s.part)} onPointerLeave={() => setActive(null)}>
            <label htmlFor={`score-${s.part}`} className="flex items-baseline gap-2 text-[17px] font-semibold text-ink">
              <span aria-hidden className={clsx('size-3 shrink-0 self-center rounded-[3px]', TONE[s.part])} />
              {s.title}
              <span className="tabular ml-auto text-sm font-normal text-stone-600">
                {Math.round(WEIGHTS[s.part] * 100)}% of the score: <span className="font-semibold text-ink">{parts[s.part].toFixed(2)}</span>
              </span>
            </label>
            <Slider
              id={`score-${s.part}`}
              min={s.min}
              max={s.max}
              step={s.step}
              value={s.now}
              aria-valuetext={s.value}
              onChange={(e) => s.set(Number(e.target.value))}
              onFocus={() => setActive(s.part)}
              onBlur={() => setActive(null)}
              className="mt-1"
            />
            <p className="tabular text-[15px] leading-snug text-ink">{s.value}</p>
            <p className="mt-0.5 text-sm leading-relaxed text-stone-500">{s.note}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
