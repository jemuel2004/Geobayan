/**
 * Chart and map colors, from the validated data-viz reference palette; do not add ad-hoc values elsewhere. Each is a
 * CSS variable with a value for the day and one for the night (globals.css), so charts follow the theme by themselves.
 * The map takes plain values: useMapColors (components/map) reads them.
 *
 * Maps are an "all-pairs" chart form, where only the first three categorical
 * slots stay distinguishable for color-vision deficiencies. The map therefore
 * highlights at most three facility groups; everything else is drawn in the
 * neutral OTHER color.
 */
export const SERIES = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)'] as const;
export const OTHER = 'var(--series-other)';
/** The only series of a chart: the color of the site, so it never reads as one of the groups above. */
export const SOLO = 'var(--series-solo)';
/** Facilities on the map while no group is highlighted. */
export const DOT = 'var(--map-dot)';

export const INK = {
  primary: 'var(--chart-ink)',
  secondary: 'var(--chart-ink-2)',
  muted: 'var(--chart-ink-3)',
  grid: 'var(--chart-grid)',
  baseline: 'var(--chart-baseline)',
  cursor: 'var(--chart-cursor)',
  surface: 'var(--chart-surface)',
} as const;

/** Sequential teal (magnitude), from little to much: darker by day, lighter by night. */
export const SEQUENTIAL = ['var(--seq-1)', 'var(--seq-2)', 'var(--seq-3)', 'var(--seq-4)', 'var(--seq-5)'] as const;

/** Ordinal teal (ordered bins such as distance bands); every step at least 2:1 against the map. */
export const ORDINAL = ['var(--ord-1)', 'var(--ord-2)', 'var(--ord-3)', 'var(--ord-4)', 'var(--ord-5)'] as const;

/** Reserved status colors, the same day and night - always paired with an icon and a label. */
export const STATUS = {
  good: '#0ca30c',
  warning: '#fab219',
  serious: '#ec835a',
  critical: '#d03b3b',
} as const;

export const NO_DATA = 'var(--no-data)';
export const NO_FACILITY = 'var(--no-facility)';
