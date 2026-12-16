'use client';

import { useMemo } from 'react';
import { classify, colorFor, fullScale, legendDigits } from '@/lib/classify';
import { placeName } from '@/lib/format';
import type { BoundaryProps, FeatureCollection } from '@/lib/types';

/** What areas can be shaded and raised by. */
export const AREA_METRICS = {
  per10k: {
    label: 'Facilities per 10,000 people',
    digits: 1,
    value: (p: BoundaryProps) => (p.population ? (p.facilities / p.population) * 10000 : null),
  },
  density: {
    label: 'People per km²',
    digits: 0,
    value: (p: BoundaryProps) => (p.population && p.area_km2 ? p.population / p.area_km2 : null),
  },
  population: { label: 'Population', digits: 0, value: (p: BoundaryProps) => p.population },
  facilities: { label: 'Facilities', digits: 0, value: (p: BoundaryProps) => p.facilities },
} as const;
export type AreaMetric = keyof typeof AREA_METRICS;

/** Classes, colors and number format of a measure over the areas on the map: the same for the map, its legend and a list beside it. */
export function useAreaShading(areas: FeatureCollection<BoundaryProps> | undefined, metric: AreaMetric) {
  return useMemo(() => {
    const { value, digits: least } = AREA_METRICS[metric];
    const properties = (areas?.features ?? []).map((f) => f.properties);
    const values = properties.map(value);
    const classes = classify(values.filter((v): v is number => v !== null));
    const full = fullScale(values);
    const beyond = properties.filter((_, i) => (values[i] ?? 0) > full);
    const digits = legendDigits(classes, least);
    // Always the same decimals, so the numbers of a list line up.
    const format = (v: number | null) => (v === null ? 'no data' : v.toLocaleString('en-PH', { minimumFractionDigits: digits, maximumFractionDigits: digits }));
    return {
      classes,
      digits,
      /** The value of the tallest block and the longest bar. */
      full,
      /** Areas whose value is beyond that: their blocks and bars are cut short. */
      beyond: beyond.map((p) => ({ name: placeName(p.name, p.level).name, times: (value(p) ?? 0) / full })),
      value: value as (p: BoundaryProps) => number | null,
      fillFor: (p: BoundaryProps) => colorFor(value(p), classes),
      format,
      /** What stands on a raised area. */
      labelFor: (p: BoundaryProps): [string, string] => [placeName(p.name, p.level).name, format(value(p))],
    };
  }, [areas, metric]);
}
export type AreaShading = ReturnType<typeof useAreaShading>;
