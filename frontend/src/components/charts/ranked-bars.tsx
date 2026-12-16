'use client';

import clsx from 'clsx';
import { useState, type MouseEvent } from 'react';
import { fullScale } from '@/lib/classify';

export interface RankedBar {
  key: string;
  name: string;
  /** Tells places of the same name apart. */
  detail?: string | null;
  value: number | null;
  /** Where the row leads; a plain click goes to onPick instead, when there is one. */
  href?: string;
}

/**
 * A ranking as bars, in the order given: the name, the bar and the value at its end, in one line where there is room
 * and in two where not (by the width of the chart, not of the screen). mark is one value to compare all others with, as
 * a dashed line. A value far beyond all others is cut short, as on the map.
 */
export function RankedBars({
  rows,
  label,
  format,
  mark,
  current,
  onPick,
  first = 25,
  showAll,
  noValue = 'no data',
}: {
  rows: RankedBar[];
  label: string;
  format: (v: number) => string;
  mark?: { label: string; value: number } | null;
  /** Key of the row that stands for what the page is about. */
  current?: string | null;
  onPick?: (key: string) => void;
  /** Rows shown at first. */
  first?: number;
  /** "Show all 1,642 cities and municipalities" */
  showAll?: string;
  noValue?: string;
}) {
  const [all, setAll] = useState(false);
  const full = fullScale(rows.map((r) => r.value));
  const shown = all ? rows : rows.slice(0, first);
  const along = (v: number) => `calc((100% - var(--end)) * ${full ? Math.min(1, v / full).toFixed(4) : 0})`;
  const marked = mark && mark.value > 0 && mark.value <= full ? mark : null;

  const pick = (e: MouseEvent, key: string) => {
    // With a key held down or the middle button it is a normal link: a new tab, a new window.
    if (!onPick || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onPick(key);
  };

  return (
    <div className="@container">
      <div className="[--end:4.75rem] [--name:100%] @[34rem]:[--name:14rem]">
        {/* Also without a mark: the bars do not jump when the measure changes. */}
        <div aria-hidden className="grid h-6 @[34rem]:grid-cols-[var(--name)_1fr]">
          {marked ? (
            <span className="relative @[34rem]:col-start-2">
              <span
                className={clsx('tabular absolute whitespace-nowrap text-xs text-stone-600', marked.value > full * 0.6 ? '-translate-x-full pr-1.5' : 'pl-1.5')}
                style={{ left: along(marked.value) }}
              >
                {marked.label} <span className="font-semibold text-ink">{format(marked.value)}</span>
              </span>
            </span>
          ) : null}
        </div>
        <ul aria-label={label}>
          {shown.map((r) => {
            const here = r.key === current;
            const beyond = r.value !== null && r.value > full;
            const content = (
              <>
                <span className="flex min-w-0 items-baseline gap-1.5 pt-2 text-sm leading-tight @[34rem]:self-center @[34rem]:pr-4 @[34rem]:pt-0">
                  <span className={clsx('truncate text-ink', here ? 'font-bold' : 'font-medium', r.href && 'underline-offset-4 group-hover:underline')}>{r.name}</span>
                  {r.detail ? <span className="min-w-0 flex-1 truncate text-[13px] text-stone-500">{r.detail}</span> : null}
                </span>
                <span className="relative block h-7 border-l border-stone-300 @[34rem]:h-9">
                  {marked ? <span aria-hidden className="absolute inset-y-0 border-l border-dashed border-stone-400" style={{ left: along(marked.value) }} /> : null}
                  {r.value ? (
                    <span
                      aria-hidden
                      className={clsx(
                        'absolute left-0 top-1/2 h-3 min-w-0.5 -translate-y-1/2 overflow-hidden rounded-r-[4px] transition-[width,background-color] duration-500 ease-(--ease-out-soft) motion-reduce:transition-none',
                        here ? 'bg-sun-500' : 'bg-brand-600 group-hover:bg-brand-500 dark:bg-brand-400 dark:group-hover:bg-brand-300',
                      )}
                      style={{ width: along(r.value) }}
                    >
                      {beyond ? <span className="absolute inset-y-0 right-[9%] w-1.5 -skew-x-[30deg] bg-plane" /> : null}
                    </span>
                  ) : null}
                  <span
                    className={clsx('tabular absolute top-1/2 -translate-y-1/2 whitespace-nowrap bg-plane px-1.5 leading-5', r.value === null ? 'text-[13px] text-stone-500' : 'text-sm font-semibold text-ink')}
                    style={{ left: r.value === null ? 0 : along(r.value) }}
                  >
                    {r.value === null ? noValue : format(r.value)}
                  </span>
                </span>
              </>
            );
            const row = 'group grid w-full outline-none @[34rem]:grid-cols-[var(--name)_1fr]';
            return (
              // All 1,642 cities: the browser only lays out those in view.
              <li key={r.key} className={shown.length > 200 ? '[contain-intrinsic-size:auto_2.25rem] [content-visibility:auto]' : undefined}>
                {r.href ? (
                  <a href={r.href} title={r.name} aria-current={here || undefined} onClick={(e) => pick(e, r.key)} className={clsx(row, 'rounded-lg focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-400')}>
                    {content}
                  </a>
                ) : (
                  <span title={r.name} className={row}>
                    {content}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      {rows.length > first ? (
        <button type="button" onClick={() => setAll((a) => !a)} className="mt-3 py-2 text-sm font-semibold text-brand-700 underline-offset-4 hover:underline dark:text-sun-300">
          {all ? `Show the first ${first}` : showAll ?? `Show all ${rows.length}`}
        </button>
      ) : null}
    </div>
  );
}
