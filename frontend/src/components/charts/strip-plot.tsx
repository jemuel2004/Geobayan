'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';

export interface StripPoint {
  key: string;
  label: string;
  value: number;
  href?: string;
}

/** Room one dot takes, with the gap to the next. Also the size of what can be tapped. */
const DOT = 24;

/** 19.4 -> 20 in four steps of 5. */
function axis(max: number): number[] {
  const unit = 10 ** Math.floor(Math.log10(max / 4));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * unit).find((n) => n * 5 >= max) ?? 10 * unit;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

/**
 * Places on one line by their value: the spread, the ends and who stands where, at a glance. Dots that would overlap
 * stack up. The two ends are named; the others say their name when pointed at, focused or tapped.
 */
export function StripPlot({ points, mean, format, label }: { points: StripPoint[]; mean?: { label: string; value: number }; format: (v: number) => string; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    if (!box.current) return;
    const sizes = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    sizes.observe(box.current);
    return () => sizes.disconnect();
  }, []);

  const sorted = useMemo(() => [...points].sort((a, b) => a.value - b.value), [points]);
  const ticks = useMemo(() => axis(Math.max(1, ...points.map((p) => p.value))), [points]);
  const x = (v: number) => (v / ticks.at(-1)!) * width;

  // Each dot takes the lowest free place above the line.
  const rows: number[][] = [];
  const placed = sorted.map((p) => {
    const at = x(p.value);
    let row = 0;
    while (rows[row]?.some((other) => Math.abs(other - at) < DOT)) row += 1;
    (rows[row] ??= []).push(at);
    return { ...p, at, row };
  });
  const height = Math.max(2, rows.length) * DOT + 52;
  const first = sorted[0];
  const last = sorted.at(-1);

  return (
    <div ref={box} role="group" aria-label={label} className="relative select-none" style={{ height: height + 28 }}>
      {width ? (
        <>
          <div aria-hidden className="absolute inset-x-0 border-t border-stone-400/60" style={{ top: height }} />
          {ticks.map((t) => (
            <span key={t} aria-hidden className="tabular absolute text-xs text-stone-500" style={{ top: height + 8, left: x(t), transform: t === 0 ? undefined : t === ticks.at(-1) ? 'translateX(-100%)' : 'translateX(-50%)' }}>
              {t}
            </span>
          ))}
          {mean ? (
            <div className="absolute border-l border-dashed border-stone-500" style={{ left: x(mean.value), top: 4, height: height - 4 }}>
              <span className="tabular absolute left-2 top-0 whitespace-nowrap text-xs text-stone-600">
                {mean.label} <span className="font-semibold text-ink">{format(mean.value)}</span>
              </span>
            </div>
          ) : null}
          {placed.map((p) => {
            const end = p.key === first?.key || p.key === last?.key;
            const on = active === p.key;
            const dot = (
              <span className={clsx('size-4 rounded-full ring-2 ring-plane transition-[transform,background-color]', on ? 'scale-125 bg-sun-500' : end ? 'bg-brand-700 dark:bg-brand-300' : 'bg-brand-500 dark:bg-brand-400')} />
            );
            const shared = {
              'aria-label': `${p.label}: ${format(p.value)}`,
              onMouseEnter: () => setActive(p.key),
              onMouseLeave: () => setActive(null),
              onFocus: () => setActive(p.key),
              onBlur: () => setActive(null),
              className: 'absolute grid place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-brand-400',
              style: { width: DOT, height: DOT, left: p.at - DOT / 2, top: height - (p.row + 1) * DOT - 2 },
            };
            return p.href ? (
              <Link key={p.key} href={p.href} {...shared}>
                {dot}
              </Link>
            ) : (
              <button key={p.key} type="button" {...shared}>
                {dot}
              </button>
            );
          })}
          {placed.map((p) => {
            const on = active === p.key;
            const end = p.key === first?.key || p.key === last?.key;
            if (!on && (!end || active)) return null;
            // The name stays inside the chart at both edges.
            const side = p.at < 90 ? 'translateX(-12px)' : p.at > width - 90 ? 'translateX(calc(-100% + 12px))' : 'translateX(-50%)';
            return (
              <span
                key={`${p.key}-name`}
                aria-hidden
                className={clsx('tabular pointer-events-none absolute z-10 whitespace-nowrap text-[13px]', on ? 'rounded-lg bg-brand-950 px-2.5 py-1.5 text-white shadow-lift ring-1 ring-white/10' : 'text-stone-700')}
                style={{ left: p.at, top: height - (p.row + 1) * DOT - (on ? 38 : 24), transform: side }}
              >
                {p.label} <span className="font-semibold">{format(p.value)}</span>
              </span>
            );
          })}
        </>
      ) : null}
    </div>
  );
}
