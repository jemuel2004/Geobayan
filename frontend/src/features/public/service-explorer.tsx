'use client';

import clsx from 'clsx';
import { useMemo, useState } from 'react';
import { ButtonLink } from '@/components/ui/button';
import { formatNumber } from '@/lib/format';
import { SERIES } from '@/lib/palette';
import type { Category, Group } from '@/lib/types';

/** Pick a service type to see how many facilities are mapped, by category. */
export function ServiceExplorer({ categories, groups }: { categories: Category[]; groups: Group[] }) {
  const [selected, setSelected] = useState<string | null>(null);
  const totals = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of categories) m.set(c.groupCode, (m.get(c.groupCode) ?? 0) + (c.facilityCount ?? 0));
    return m;
  }, [categories]);
  const active = groups.find((g) => g.code === (selected ?? groups[0]?.code));
  const items = categories.filter((c) => c.groupCode === active?.code).sort((a, b) => (b.facilityCount ?? 0) - (a.facilityCount ?? 0));
  const max = Math.max(1, ...items.map((c) => c.facilityCount ?? 0));

  if (!active) return null;
  return (
    <div>
      {/* One row that scrolls sideways on phones (eight types would take six rows); wrapped from 640px. */}
      <div
        role="tablist"
        aria-label="Service type"
        className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {groups.map((g) => {
          const on = g.code === active.code;
          return (
            <button
              key={g.code}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls="service-panel"
              onClick={() => setSelected(g.code)}
              className={clsx(
                'inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors',
                on ? 'bg-ink text-white' : 'bg-white text-stone-600 ring-1 ring-inset ring-sand-200 hover:text-ink hover:ring-sand-300',
              )}
            >
              {g.name}
              <span className={clsx('tabular text-xs font-medium', on ? 'text-white/60' : 'text-stone-400')}>{formatNumber(totals.get(g.code) ?? 0)}</span>
            </button>
          );
        })}
      </div>

      <div
        id="service-panel"
        key={active.code}
        role="tabpanel"
        aria-label={active.name}
        className="mt-6 grid overflow-hidden rounded-2xl bg-white ring-1 ring-sand-200 animate-fade-in lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]"
      >
        <div className="border-b border-sand-200 p-7 sm:p-9 lg:border-b-0 lg:border-r">
          <h3 className="text-2xl font-semibold text-ink">{active.name}</h3>
          {active.description ? <p className="mt-1.5 max-w-sm text-[15px] text-stone-600">{active.description}</p> : null}
          <p className="tabular mt-8 font-display text-5xl font-semibold text-ink">{formatNumber(totals.get(active.code) ?? 0)}</p>
          <p className="text-sm text-stone-500">facilities mapped</p>
          <ButtonLink href={`/explore?highlight=${active.code}`} className="mt-8">
            See them on the map
          </ButtonLink>
        </div>

        <ul className="flex flex-col justify-center gap-5 p-7 sm:p-9">
          {items.map((c) => (
            <li key={c.code}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-medium text-stone-700">{c.name}</span>
                <span className="tabular font-semibold text-ink">{formatNumber(c.facilityCount ?? 0)}</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-sand-100">
                <div
                  className="h-full rounded-full transition-[width] duration-700 ease-out"
                  style={{ width: `${((c.facilityCount ?? 0) / max) * 100}%`, background: SERIES[0] }}
                />
              </div>
            </li>
          ))}
          {items.length === 0 ? <li className="text-sm text-stone-500">No facility types in this group yet.</li> : null}
        </ul>
      </div>
    </div>
  );
}
