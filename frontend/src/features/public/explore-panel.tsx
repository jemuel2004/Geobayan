'use client';

import clsx from 'clsx';
import { Check, LocateFixed } from 'lucide-react';
import { useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { CategorySelect } from '@/components/category-select';
import { AREA_METRICS, type AreaMetric, type AreaShading } from '@/components/map/area-metrics';
import { groupColor, MAX_HIGHLIGHT, toggleHighlight } from '@/components/map/groups';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/feedback';
import { SortButton, TextSelect } from '@/components/ui/list-controls';
import { LoadProblem } from '@/components/ui/load-problem';
import { countOf, formatDistance, formatNumber, formatPercent, placeName } from '@/lib/format';
import type { BoundaryProps, Category, Group } from '@/lib/types';

/** What a measure is made of, for one place. */
export interface PlaceFigures {
  facilities: number | null;
  population: number | null;
  areaKm2: number | null;
  censusYear: number | null;
}

const per10k = ({ facilities, population }: PlaceFigures) => (population && facilities !== null ? (facilities / population) * 10000 : null);
const density = ({ population, areaKm2 }: PlaceFigures) => (population && areaKm2 ? population / areaKm2 : null);
const short = (v: number | null) => formatNumber(v, v !== null && v > 0 && v < 1 ? 2 : 1);

/** The chosen measure of a place in one large number, and underneath what it is made of. */
export function Headline({ metric, place, country, isCountry, facilities }: { metric: AreaMetric; place: PlaceFigures; country: PlaceFigures | null; isCountry: boolean; /** "facilities", "health facilities" */ facilities: string }) {
  const people = place.population === null ? null : `${formatNumber(place.population)} people`;
  const inService = `${formatNumber(place.facilities)} in service`;
  const NO_CENSUS = 'no census figure here';
  const census = place.censusYear ? `${place.censusYear} census` : '';
  const { value, unit, parts, nationwide } = {
    per10k: { value: short(per10k(place)), unit: `${facilities} per 10,000 people`, parts: people ? `${inService} for ${people}` : `${inService}, ${NO_CENSUS}`, nationwide: country && short(per10k(country)) },
    density: {
      value: formatNumber(density(place)),
      unit: 'people per km²',
      parts: `${people ?? NO_CENSUS} on ${formatNumber(place.areaKm2, (place.areaKm2 ?? 0) < 10 ? 2 : 0)} km²`,
      nationwide: country && formatNumber(density(country)),
    },
    population: { value: formatNumber(place.population), unit: 'people', parts: census, nationwide: country && formatNumber(country.population) },
    facilities: { value: formatNumber(place.facilities), unit: `${facilities} in service`, parts: people ? `for ${people}` : NO_CENSUS, nationwide: country && formatNumber(country.facilities) },
  }[metric];
  return (
    <>
      <p className="mt-2.5 flex flex-wrap items-baseline gap-x-2">
        <span className="tabular font-display text-[32px] font-semibold leading-none text-ink lg:text-4xl lg:leading-none">{value}</span>
        <span className="text-[15px] text-stone-700">{unit}</span>
      </p>
      <p className="tabular mt-1.5 text-[13px] leading-snug text-stone-500">
        {parts}
        {!isCountry && nationwide ? <span className="whitespace-nowrap"> · nationwide {nationwide}</span> : null}
      </p>
    </>
  );
}

/** Tabs in one line of text; the arrow keys move between them. */
export function Tabs<T extends string>({ id, label, value, options, onChange, className }: { id: string; label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; className?: string }) {
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = options[(options.findIndex((o) => o.value === value) + step + options.length) % options.length]!;
    onChange(next.value);
    e.currentTarget.querySelector<HTMLElement>(`[data-tab="${next.value}"]`)?.focus();
  };
  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className={clsx('flex gap-6 border-b border-sand-200', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          id={`${id}-${o.value}-tab`}
          data-tab={o.value}
          aria-selected={o.value === value}
          aria-controls={`${id}-panel`}
          tabIndex={o.value === value ? 0 : -1}
          onClick={() => onChange(o.value)}
          className={clsx(
            'relative min-h-11 text-sm font-semibold transition-colors',
            o.value === value ? 'text-ink after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-full after:bg-brand-600 dark:after:bg-sun-300' : 'text-stone-500 hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Rows shown at first; a large city has hundreds of barangays. */
const FIRST = 40;

/**
 * The areas on the map as a ranked list: the same colors, and bars as long as the areas are tall in 3D. It is the map
 * for the keyboard and for screen readers, too.
 */
export function AreaRanking({
  areas,
  failed,
  shading,
  metric,
  onMetric,
  metricLabel,
  selected,
  onPoint,
  onPick,
}: {
  areas: BoundaryProps[] | undefined;
  /** They could not be loaded (the page says why). */
  failed: boolean;
  shading: AreaShading;
  metric: AreaMetric;
  onMetric: (m: AreaMetric) => void;
  /** Names the measure when it counts only some facilities. */
  metricLabel?: string;
  selected: string | null;
  onPoint: (code: string | null) => void;
  onPick: (code: string) => void;
}) {
  const [fewestFirst, setFewestFirst] = useState(false);
  const [all, setAll] = useState(false);
  const rows = useMemo(() => {
    const found = (areas ?? []).map((p) => ({ p, value: shading.value(p) }));
    // Areas without a census figure come last either way.
    return found.sort((a, b) => (a.value === null ? 1 : b.value === null ? -1 : fewestFirst ? a.value - b.value : b.value - a.value));
  }, [areas, shading, fewestFirst]);
  const shown = all ? rows : rows.slice(0, FIRST);
  const level = areas?.[0]?.level ?? 'region';
  return (
    <div onMouseLeave={() => onPoint(null)}>
      <div className="flex items-center justify-between gap-2 px-5 pb-1 pt-3">
        <TextSelect label="Shade and rank areas by" value={metric} onChange={(e) => onMetric(e.target.value as AreaMetric)} className="-ml-2">
          {Object.entries(AREA_METRICS).map(([key, m]) => (
            <option key={key} value={key}>
              {key === metric ? (metricLabel ?? m.label) : m.label}
            </option>
          ))}
        </TextSelect>
        <SortButton fewestFirst={fewestFirst} onChange={setFewestFirst} className="-mr-2" />
      </div>
      {areas ? (
        <ul aria-label={countOf(rows.length, level)}>
          {shown.map(({ p, value }) => {
            const here = p.psgc_code === selected;
            return (
              <li key={p.psgc_code}>
                <button
                  type="button"
                  aria-current={here || undefined}
                  title={p.name}
                  onMouseEnter={() => onPoint(p.psgc_code)}
                  onFocus={() => onPoint(p.psgc_code)}
                  onBlur={() => onPoint(null)}
                  onClick={() => onPick(p.psgc_code)}
                  className={clsx('block w-full px-5 py-2 text-left outline-none transition-colors focus-visible:bg-sand-100', here ? 'bg-brand-50' : 'hover:bg-sand-50')}
                >
                  <span className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="truncate font-medium text-ink">{placeName(p.name, p.level).name}</span>
                    <span className={clsx('tabular shrink-0', value === null ? 'text-[13px] text-stone-500' : 'font-semibold text-ink')}>{value === null ? 'no census figure' : shading.format(value)}</span>
                  </span>
                  <span aria-hidden className="relative mt-1.5 block h-1.5 overflow-hidden rounded-full bg-sand-100">
                    <span
                      className="block h-full rounded-full transition-[width] duration-500 ease-(--ease-out-soft) motion-reduce:transition-none"
                      style={{ width: value && shading.full ? `${Math.max(1, Math.min(1, value / shading.full) * 100)}%` : 0, background: shading.fillFor(p) ?? undefined }}
                    />
                    {/* Far beyond all others: the bar is cut, as the block on the map is. */}
                    {value && value > shading.full ? <span className="absolute inset-y-0 right-[9%] w-1 -skew-x-[30deg] bg-surface" /> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : failed ? null : (
        <div aria-hidden className="space-y-4 px-5 py-3">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="h-7 animate-pulse rounded-md bg-sand-100" />
          ))}
        </div>
      )}
      {rows.length > FIRST ? (
        <button type="button" onClick={() => setAll((a) => !a)} className="mx-5 my-3 text-sm font-semibold text-brand-700 underline-offset-4 hover:underline">
          {all ? `Show the first ${FIRST}` : `Show all ${countOf(rows.length, level)}`}
        </button>
      ) : null}
    </div>
  );
}

/** The types of facilities with their numbers in this place. Up to three can be picked: only those are then on the map. */
export function ServicePicker({ groups, counts, highlight, onHighlight }: { groups: Group[]; counts: Map<string, number> | null; highlight: (string | null)[]; onHighlight: (next: (string | null)[]) => void }) {
  const active = highlight.filter(Boolean).length;
  const total = [...(counts?.values() ?? [])].reduce((sum, n) => sum + n, 0);
  return (
    <div className="px-5 pb-4 pt-3">
      <p className="flex min-h-9 items-center justify-between gap-3 text-[13px] text-stone-600">
        {active ? `Only ${active === 1 ? 'this type is' : 'these types are'} on the map.` : `Pick up to ${MAX_HIGHLIGHT} types to see only those.`}
        {active ? (
          <button type="button" onClick={() => onHighlight(highlight.map(() => null))} className="-mr-2 shrink-0 rounded-lg px-2 py-1 font-semibold text-brand-700 hover:bg-sand-100">
            Show all
          </button>
        ) : null}
      </p>
      <ul className="border-t border-sand-200">
        {groups.map((g) => {
          const on = highlight.includes(g.code);
          const n = counts?.get(g.code) ?? 0;
          return (
            <li key={g.code} className="border-b border-sand-200">
              <button
                type="button"
                aria-pressed={on}
                disabled={!on && active >= MAX_HIGHLIGHT}
                onClick={() => onHighlight(toggleHighlight(highlight, g.code))}
                className="group flex min-h-11 w-full items-center gap-3 text-left text-sm disabled:cursor-not-allowed disabled:opacity-45"
              >
                {/* Picked: the color of its dots on the map. */}
                <span
                  aria-hidden
                  className={clsx('grid size-[18px] shrink-0 place-items-center rounded-full text-white', !on && 'ring-2 ring-inset ring-stone-300 group-enabled:group-hover:ring-brand-600')}
                  style={on ? { background: groupColor(g.code, highlight) } : undefined}
                >
                  {on ? <Check className="size-3" strokeWidth={3.5} /> : null}
                </span>
                <span className={clsx('min-w-0 flex-1 truncate', on ? 'font-semibold text-ink' : 'font-medium text-stone-700 group-hover:text-ink')}>{g.name}</span>
                <span className="tabular shrink-0 font-semibold text-ink">{counts ? formatNumber(n) : '…'}</span>
                <span className="tabular w-10 shrink-0 text-right text-[13px] text-stone-500">{total ? formatPercent(n / total, n / total < 0.1 ? 1 : 0) : ''}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export interface NearestItem {
  id: number;
  name: string | null;
  categoryName: string;
  distanceM: number;
  bearingDeg: number;
  lat: number;
  lon: number;
  barangayName: string | null;
  municipalityName: string | null;
}

const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
const compass = (deg: number) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

/** The closest facilities to a starting point, numbered like the pins on the map. */
export function NearestList({
  items,
  started,
  loading,
  error,
  note,
  categories,
  groups,
  category,
  onCategory,
  onLocate,
  locating,
  onPick,
  onClear,
}: {
  items: NearestItem[];
  /** A starting point is chosen. */
  started: boolean;
  loading: boolean;
  /** The distances could not be loaded. */
  error: Error | undefined;
  /** There is no starting point, or it is abroad. */
  note: ReactNode;
  categories: Category[];
  groups: Group[];
  category: string;
  onCategory: (code: string) => void;
  onLocate: () => void;
  locating: boolean;
  onPick: (index: number) => void;
  onClear: () => void;
}) {
  return (
    <div className="px-5 pb-4 pt-4">
      <p className="text-sm leading-relaxed text-stone-600">
        <span className="pointer-coarse:hidden">Click</span>
        <span className="hidden pointer-coarse:inline">Tap</span> {started ? 'another place on the map to start from there.' : 'a place on the map to start from, or use your own location.'}
      </p>
      <div className="mt-3 flex gap-2">
        <CategorySelect categories={categories} groups={groups} value={category} onChange={onCategory} placeholder="Any type of facility" allowEmpty className="min-w-0 flex-1" />
        <Button variant="secondary" loading={locating} onClick={onLocate} icon={<LocateFixed className="size-4" aria-hidden />}>
          My location
        </Button>
      </div>
      {note ? (
        <Alert tone="warning" className="mt-3">
          {note}
        </Alert>
      ) : null}
      {error ? <LoadProblem error={error} className="mt-3" /> : null}
      {loading ? (
        <div role="status" className="mt-4 space-y-3">
          <span className="sr-only">Measuring distances</span>
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="h-10 animate-pulse rounded-lg bg-sand-100" />
          ))}
        </div>
      ) : null}
      {items.length ? (
        <>
          <ol className="mt-4 border-t border-sand-200">
            {items.map((n, i) => (
              <li key={n.id} className="border-b border-sand-200">
                <button type="button" onClick={() => onPick(i)} className="group flex w-full items-center gap-3 py-2.5 text-left">
                  <span aria-hidden className="tabular grid size-7 shrink-0 place-items-center rounded-full bg-brand-700 text-[13px] font-bold text-white dark:bg-sun-300 dark:text-brand-950">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink underline-offset-4 group-hover:underline">{n.name ?? `Unnamed ${n.categoryName.toLowerCase()}`}</span>
                    <span className="block truncate text-[13px] text-stone-500">{n.categoryName}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="tabular block text-sm font-semibold text-ink">{formatDistance(n.distanceM)}</span>
                    <span className="block text-[13px] text-stone-500">{compass(n.bearingDeg)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <p className="mt-3 flex items-center justify-between gap-3 text-[13px] text-stone-500">
            Distances are in a straight line.
            <button type="button" onClick={onClear} className="-mr-2 rounded-lg px-2 py-1 font-semibold text-brand-700 hover:bg-sand-100">
              Clear
            </button>
          </p>
        </>
      ) : null}
    </div>
  );
}
