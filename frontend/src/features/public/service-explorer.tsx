'use client';

import clsx from 'clsx';
import { ArrowRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { groupIcon } from '@/components/map/groups';
import { CountUp } from '@/components/motion/count-up';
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
      <div role="tablist" aria-label="Service type" className="flex flex-wrap gap-2">
        {groups.map((g) => {
          const on = g.code === active.code;
          return (
            <button
              key={g.code}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setSelected(g.code)}
              className={clsx(
                'inline-flex items-center gap-2 rounded-full py-1.5 pl-1.5 pr-3.5 text-sm font-semibold transition-all',
                on ? 'bg-brand-700 text-white shadow-lg shadow-brand-700/25' : 'bg-white text-stone-600 ring-1 ring-stone-200 hover:text-ink hover:ring-stone-300',
              )}
            >
              <span
                className={clsx(
                  'flex size-7 items-center justify-center rounded-full [&_svg]:size-3.5',
                  on ? 'bg-white/15 text-sun-300' : 'bg-sand-100 text-brand-600',
                )}
              >
                {groupIcon(g.code)}
              </span>
              {g.name}
              <span className={clsx('tabular text-xs', on ? 'text-white/60' : 'text-stone-400')}>{formatNumber(totals.get(g.code) ?? 0)}</span>
            </button>
          );
        })}
      </div>

      <div
        key={active.code}
        role="tabpanel"
        className="mt-6 grid overflow-hidden rounded-3xl bg-white shadow-soft ring-1 ring-stone-200/80 animate-fade-in lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]"
      >
        <div className="relative overflow-hidden bg-gradient-to-br from-brand-50 to-white p-7 sm:p-9">
          <div aria-hidden className="absolute -bottom-20 -right-20 size-56 rounded-full bg-brand-100/70 blur-2xl" />
          <div className="relative">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-400 to-brand-700 text-white shadow-lg shadow-brand-700/30 [&_svg]:size-7">
              {groupIcon(active.code)}
            </span>
            <h3 className="mt-6 text-2xl font-semibold text-ink">{active.name}</h3>
            {active.description ? <p className="mt-1 max-w-xs text-sm text-stone-500">{active.description}</p> : null}
            <p className="mt-6 font-display text-5xl font-semibold text-ink">
              <CountUp value={totals.get(active.code) ?? 0} duration={700} />
            </p>
            <p className="text-sm text-stone-500">facilities mapped</p>
            <ButtonLink href={`/explore?highlight=${active.code}`} className="mt-7" icon={<ArrowRight className="size-4" />}>
              See them on the map
            </ButtonLink>
          </div>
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
