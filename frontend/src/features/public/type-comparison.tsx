'use client';

import clsx from 'clsx';
import { useId, useMemo, useState, type ReactNode } from 'react';
import { DataTable } from '@/components/ui/data-table';
import { TextSelect } from '@/components/ui/list-controls';
import { Segmented } from '@/components/ui/segmented';
import { useApi } from '@/lib/api';
import { countOf, formatNumber, placeName } from '@/lib/format';
import type { AreaOption, Category } from '@/lib/types';
import { SearchBox } from './search-box';

/** A place with everything counted in it. */
export interface CountedPlace {
  name: string;
  population: number | null;
  /** Facilities in service by type. */
  counts: Map<string, number>;
}

interface TypeRow {
  category: Category;
  count: number;
  rate: number | null;
  otherRate: number | null;
  /** How many there would be here at the other place's rate. */
  expected: number | null;
  /** count / expected; null when fewer than one would be expected: chance decides then. */
  ratio: number | null;
}

const perPeople = (n: number, people: number | null) => (people ? (n / people) * 10_000 : null);
/** Few hospitals, many schools: as many decimals as the number needs. */
const rateText = (v: number | null) => formatNumber(v, v === null || v >= 10 ? 1 : v >= 1 ? 2 : 3);

const percentApart = (ratio: number) => Math.round(Math.abs(ratio - 1) * 100);
const aboutTheSame = (ratio: number) => percentApart(ratio) < 5;

/** "35% fewer", "2.1 times as many" */
function inWords(ratio: number): string {
  if (ratio === 0) return 'none here';
  if (ratio >= 1.95) return `${formatNumber(ratio, 1)} times as many`;
  return aboutTheSame(ratio) ? 'about the same' : `${percentApart(ratio)}% ${ratio > 1 ? 'more' : 'fewer'}`;
}

/** Place on the scale, 0 to 1: a quarter as many on the left edge, as many in the middle, four times on the right. */
const along = (ratio: number) => Math.min(1, Math.max(0, (Math.log2(Math.max(ratio, 1e-6)) + 2) / 4));

/**
 * The types of facilities of a place against those of another one, each for the same number of people; the largest gaps
 * come first. Without another place (the country itself) these are plain numbers. Choosing a type ranks the areas by it.
 */
export function TypeComparison({ here, other, categories, type, onType, picker }: { here: CountedPlace; other: CountedPlace | null; categories: Category[]; type: string | null; onType: (code: string | null) => void; picker?: ReactNode }) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const rows = useMemo<TypeRow[]>(
    () =>
      categories.map((category) => {
        const count = here.counts.get(category.code) ?? 0;
        const rate = perPeople(count, here.population);
        const otherRate = other ? perPeople(other.counts.get(category.code) ?? 0, other.population) : null;
        const expected = otherRate === null || here.population === null ? null : (otherRate * here.population) / 10_000;
        return { category, count, rate, otherRate, expected, ratio: expected !== null && expected >= 1 ? count / expected : null };
      }),
    [categories, here, other],
  );
  const compared = other ? rows.filter((r) => r.ratio !== null).sort((a, b) => a.ratio! - b.ratio!) : [];
  const rest = other ? rows.filter((r) => r.ratio === null) : [];
  const counted = [...rows].sort((a, b) => b.count - a.count);
  const most = counted[0]?.count ?? 0;

  return (
    <section aria-labelledby="types-heading" className="min-w-0">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h3 id="types-heading" className="text-xl font-semibold text-ink">
          Facilities by type
        </h3>
        <Segmented
          ariaLabel="Show the types as"
          value={view}
          onChange={setView}
          options={[
            { value: 'chart', label: 'Chart' },
            { value: 'table', label: 'Table' },
          ]}
        />
      </div>
      <div className="mt-2 min-h-11 text-sm text-stone-600">{picker ?? <p className="flex min-h-9 items-center">Choose a type to rank the areas by it.</p>}</div>

      {view === 'table' ? (
        <div className="mt-3 animate-fade-in">
          <DataTable
            rows={rows}
            rowKey={(r) => r.category.code}
            initialSort={{ key: 'count', dir: 'desc' }}
            dense
            columns={[
              { key: 'name', header: 'Type', sortValue: (r) => r.category.name, render: (r) => r.category.name },
              { key: 'count', header: 'Facilities', align: 'right', sortValue: (r) => r.count, render: (r) => formatNumber(r.count) },
              { key: 'rate', header: 'Per 10,000', align: 'right', sortValue: (r) => r.rate, render: (r) => rateText(r.rate) },
              ...(other ? [{ key: 'other', header: other.name, align: 'right' as const, sortValue: (r: TypeRow) => r.otherRate, render: (r: TypeRow) => rateText(r.otherRate) }] : []),
            ]}
          />
        </div>
      ) : (
        <div className="@container mt-3">
          {/* The names over the scale; also without one, so that both lists of the page start at the same height. */}
          <div aria-hidden className={clsx('grid h-6 grid-cols-1 text-[11px] text-stone-500 @[30rem]:grid-cols-[13.5rem_1fr_8rem] @[30rem]:gap-x-4', !other && 'max-lg:hidden')}>
            {other ? (
              <span className="relative @[30rem]:col-start-2">
                {[
                  { at: 0.25, label: 'half' },
                  { at: 0.5, label: 'as many' },
                  { at: 0.75, label: 'double' },
                ].map((t) => (
                  <span key={t.label} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${t.at * 100}%` }}>
                    {t.label}
                  </span>
                ))}
              </span>
            ) : null}
          </div>
          <ul aria-label={other ? `Types of facilities in ${here.name} compared with ${other.name}` : `Types of facilities in ${here.name}`}>
            {(other ? compared : counted).map((r) => {
              const on = r.category.code === type;
              const detail = other
                ? `${formatNumber(r.count)} in ${here.name}. At the rate of ${other.name} there would be ${formatNumber(r.expected, r.expected! < 10 ? 1 : 0)}.`
                : `${formatNumber(r.count)} in ${here.name}`;
              return (
                <li key={r.category.code}>
                  <button
                    type="button"
                    aria-pressed={on}
                    title={detail}
                    onClick={() => onType(on ? null : r.category.code)}
                    className="group grid w-full grid-cols-[1fr_auto] items-center gap-x-4 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-400 @[30rem]:min-h-9 @[30rem]:grid-cols-[13.5rem_1fr_8rem]"
                  >
                    <span className="flex min-w-0 items-center gap-2 pt-2 text-sm leading-tight @[30rem]:pt-0">
                      <span className={clsx('underline-offset-4 group-hover:underline', on ? 'font-bold text-ink' : 'font-medium text-ink')}>{r.category.name}</span>
                      {on ? <span aria-hidden className="size-2 shrink-0 rounded-full bg-sun-500" /> : null}
                    </span>
                    {other ? (
                      <>
                        <span className="tabular whitespace-nowrap pt-2 text-right text-sm font-semibold text-ink @[30rem]:order-last @[30rem]:pt-0">{inWords(r.ratio!)}</span>
                        <RatioTrack ratio={r.ratio!} />
                      </>
                    ) : (
                      <>
                        <span className="tabular pt-2 text-right text-sm font-semibold text-ink @[30rem]:order-last @[30rem]:pt-0">{formatNumber(r.count)}</span>
                        <span aria-hidden className="relative h-6 @max-[30rem]:col-span-2 @[30rem]:h-9">
                          <span className="absolute inset-x-0 top-1/2 h-3 -translate-y-1/2 border-l border-stone-300">
                            <span
                              className="block h-full min-w-0.5 rounded-r-[4px] bg-brand-600 transition-[width,background-color] duration-500 ease-(--ease-out-soft) group-hover:bg-brand-500 motion-reduce:transition-none dark:bg-brand-400 dark:group-hover:bg-brand-300"
                              style={{ width: `${most ? (r.count / most) * 100 : 0}%` }}
                            />
                          </span>
                        </span>
                      </>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="mt-4 max-w-xl text-[13px] leading-relaxed text-stone-500">
            {rest.length
              ? `${compared.length ? 'Too few people live here to compare' : 'Too few people live here to compare any type. Counted'}: ${rest.map((r) => `${r.category.name.toLowerCase()}${r.count ? ` (${r.count})` : ''}`).join(', ')}. `
              : null}
            A low number can also mean that some are not mapped yet.
          </p>
        </div>
      )}
    </section>
  );
}

/** A dot on a scale that has "as many" in its middle, tied to it by a line: teal to the right of it, coral to the left. */
function RatioTrack({ ratio }: { ratio: number }) {
  const x = along(ratio);
  const color = aboutTheSame(ratio) ? 'bg-stone-400' : ratio > 1 ? 'bg-brand-600 dark:bg-brand-400' : 'bg-coral-500';
  return (
    <span aria-hidden className="relative block h-6 @max-[30rem]:col-span-2 @[30rem]:h-9">
      {[0.25, 0.75].map((at) => (
        <span key={at} className="absolute inset-y-0 w-px bg-ink/[0.08] dark:bg-white/10" style={{ left: `${at * 100}%` }} />
      ))}
      <span className="absolute inset-y-0 left-1/2 w-px bg-stone-400" />
      <span
        className={clsx('absolute top-1/2 h-0.5 -translate-y-1/2 transition-[left,width] duration-500 ease-(--ease-out-soft) motion-reduce:transition-none', color)}
        style={{ left: `${Math.min(x, 0.5) * 100}%`, width: `${Math.abs(x - 0.5) * 100}%` }}
      />
      <span
        className={clsx('absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-plane transition-[left] duration-500 ease-(--ease-out-soft) motion-reduce:transition-none', color)}
        style={{ left: `${x * 100}%` }}
      />
    </span>
  );
}

const ELSEWHERE = 'elsewhere';

/** What to compare with: the country, the larger areas around the place, its neighbors, or any place by name. */
export function OtherPlacePicker({
  area,
  parents,
  value,
  valueName,
  onChange,
}: {
  area: { psgcCode: string; name: string; level: string };
  parents: { code: string; name: string; level: string }[];
  /** Code of the other place, null for the country. */
  value: string | null;
  valueName: string;
  onChange: (code: string | null) => void;
}) {
  const id = useId();
  const [searching, setSearching] = useState(false);
  const parent = parents.at(-1);
  const { data } = useApi<{ data: AreaOption[] }>(`/public/boundaries/children${parent ? `?parent=${parent.code}` : ''}`);
  const neighbors = (data?.data ?? []).filter((o) => o.level === area.level && o.psgcCode !== area.psgcCode);
  const known = value === null || parents.some((p) => p.code === value) || neighbors.some((n) => n.psgcCode === value);
  return (
    <div>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        Compared with
        <TextSelect
          boxed
          label={`Compare ${placeName(area.name, area.level).name} with`}
          value={searching ? ELSEWHERE : (value ?? '')}
          onChange={(e) => {
            setSearching(e.target.value === ELSEWHERE);
            if (e.target.value !== ELSEWHERE) onChange(e.target.value || null);
          }}
        >
          {known ? null : <option value={value!}>{valueName}</option>}
          <option value="">Philippines</option>
          {parents.map((p) => (
            <option key={p.code} value={p.code}>
              {placeName(p.name, p.level).name}
            </option>
          ))}
          <option value={ELSEWHERE}>Another place…</option>
          {neighbors.length ? (
            <optgroup label={parent ? `In ${placeName(parent.name, parent.level).name}` : countOf(neighbors.length, area.level)}>
              {neighbors.map((n) => (
                <option key={n.psgcCode} value={n.psgcCode}>
                  {placeName(n.name, n.level).name}
                </option>
              ))}
            </optgroup>
          ) : null}
        </TextSelect>
        for the same number of people.
      </p>
      {searching ? (
        <div className="relative z-20 mt-2 animate-fade-in">
          <SearchBox
            id={`${id}-other`}
            label="Find a place to compare with"
            placeholder="Find a place to compare with"
            placesOnly
            autoFocus
            onPick={(hit) => {
              setSearching(false);
              if (hit.kind === 'area') onChange(hit.area.psgcCode);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
