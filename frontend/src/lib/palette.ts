/**
 * Chart and map colors. Values come from the validated data-viz reference
 * palette; do not add ad-hoc hex values elsewhere.
 *
 * Maps are an "all-pairs" chart form, where only the first three categorical
 * slots stay distinguishable for color-vision deficiencies. The map therefore
 * highlights at most three facility groups; everything else is drawn in the
 * neutral OTHER color.
 */
export const SERIES = ['#2a78d6', '#eb6834', '#1baf7a'] as const;
export const OTHER = '#898781';
export const CLUSTER = '#52514e';

export const INK = {
  primary: '#0b0b0b',
  secondary: '#52514e',
  muted: '#898781',
  grid: '#e1e0d9',
  baseline: '#c3c2b7',
  surface: '#fcfcfb',
} as const;

/** Sequential blue (magnitude): steps 100 / 250 / 400 / 550 / 700. */
export const SEQUENTIAL = ['#cde2fb', '#86b6ef', '#3987e5', '#1c5cab', '#0d366b'] as const;

/** Ordinal blue (ordered bins such as distance bands): steps 250-650, light end >= 2:1. */
export const ORDINAL = ['#86b6ef', '#5598e7', '#2a78d6', '#1c5cab', '#104281'] as const;

/** Reserved status colors - always paired with an icon and a label. */
export const STATUS = {
  good: '#0ca30c',
  warning: '#fab219',
  serious: '#ec835a',
  critical: '#d03b3b',
} as const;

export const NO_DATA = '#d9d8d2';
export const NO_FACILITY = '#52514e';
