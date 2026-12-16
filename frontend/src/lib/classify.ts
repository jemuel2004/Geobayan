import { NO_DATA, SEQUENTIAL } from './palette';

export interface Classification {
  breaks: number[];
  colors: string[];
  min: number | null;
  max: number | null;
}

/** Spreads n classes across the sequential ramp so few classes stay distinguishable. */
function classColors(n: number): string[] {
  if (n <= 1) return [SEQUENTIAL[2]];
  return Array.from({ length: n }, (_, i) => SEQUENTIAL[Math.round((i * (SEQUENTIAL.length - 1)) / (n - 1))]!);
}

/**
 * Quantile classification (up to 5 classes) with duplicate breaks removed, so
 * a handful of areas or identical values never produce empty "5.7 to 5.7" classes.
 */
export function classify(values: number[], maxClasses = SEQUENTIAL.length): Classification {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!sorted.length) return { breaks: [], colors: [], min: null, max: null };
  const min = sorted[0]!;
  const raw: number[] = [];
  for (let i = 1; i < maxClasses; i += 1) {
    raw.push(sorted[Math.min(sorted.length - 1, Math.floor((i / maxClasses) * sorted.length))]!);
  }
  const breaks = [...new Set(raw)].filter((b) => b > min);
  return { breaks, colors: classColors(breaks.length + 1), min, max: sorted[sorted.length - 1]! };
}

/**
 * The value drawn at full height or length: the largest one, unless it stands so far out that all others would look
 * flat (Metro Manila's density is 22 times that of the next region). Values above a gap of more than twice the next
 * one are then beyond the scale: at most one in twenty, and only among five areas or more.
 */
export function fullScale(values: (number | null)[]): number {
  const sorted = values.filter((v): v is number => v !== null && Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  const n = sorted.length;
  if (!n) return 0;
  const outliers = n < 5 ? 0 : Math.max(1, Math.floor(n / 20));
  const gap = sorted.findIndex((v, i) => i >= n - outliers && v > 2 * sorted[i - 1]!);
  // What is beyond the scale is still drawn a little larger than all that fits.
  return gap > 0 ? sorted[gap - 1]! * 1.12 : sorted[n - 1]!;
}

export function colorFor(value: number | null, c: Classification): string | null {
  if (value === null || !Number.isFinite(value) || !c.colors.length) return null;
  let i = 0;
  while (i < c.breaks.length && value >= c.breaks[i]!) i += 1;
  return c.colors[i]!;
}

/**
 * Fewest decimals, from `min` up, that keep the class limits apart and above zero, so small values (a few hospitals
 * per 10,000 people) never read "0.1 to under 0.1" or "Under 0".
 */
export function legendDigits(c: Classification, min: number, extra = 3): number {
  const limits = c.breaks.length ? c.breaks : c.min === null || c.max === null ? [] : [...new Set([c.min, c.max])];
  for (let d = min; d < min + extra; d += 1) {
    const shown = limits.map((v) => v.toFixed(d));
    if (new Set(shown).size === shown.length && limits.every((v, i) => v <= 0 || Number(shown[i]) > 0)) return d;
  }
  return min + extra;
}

export function legendFor(c: Classification, format: (n: number) => string, noDataLabel = 'No data') {
  if (c.min === null || c.max === null) return [];
  const items =
    c.breaks.length === 0
      ? [{ label: c.min === c.max ? format(c.min) : `${format(c.min)} to ${format(c.max)}`, color: c.colors[0]! }]
      : c.colors.map((color, i) => {
          const lo = i === 0 ? null : c.breaks[i - 1]!;
          const hi = i < c.breaks.length ? c.breaks[i]! : null;
          const label = lo === null ? `Under ${format(hi!)}` : hi === null ? `${format(lo)} or more` : `${format(lo)} to under ${format(hi)}`;
          return { label, color };
        });
  return [...items.map((i) => ({ ...i, shape: 'square' as const })), { label: noDataLabel, color: NO_DATA, shape: 'square' as const }];
}
