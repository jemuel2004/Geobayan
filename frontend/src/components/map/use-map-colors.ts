'use client';

import { useMemo } from 'react';
import { useTheme } from '@/lib/theme';

const known = new Map<string, string>();

/** The value a palette color (lib/palette.ts) has in the theme on screen: 'var(--series-1)' -> '#2a78d6'. */
function valueOf(color: string): string {
  const name = /^var\((--[\w-]+)\)$/.exec(color)?.[1];
  if (!name) return color;
  const key = `${document.documentElement.dataset.theme}${name}`;
  let value = known.get(key);
  if (!value) {
    value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    if (value) known.set(key, value);
  }
  return value || '#888888';
}

/**
 * Plain color values for the map, which cannot read CSS variables. The function is a new one after each change of the
 * theme, so layers that depend on it repaint themselves.
 */
export function useMapColors(): (color: string) => string {
  const { theme } = useTheme();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the values behind valueOf change with the theme
  return useMemo(() => (color: string) => valueOf(color), [theme]);
}

/** How light a color looks, 0 to 1 (the relative luminance of WCAG). */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** Text that stands on a color: light on dark and dark on light, with an edge in a stronger shade of that color. */
export function inkOn(fill: string): { ink: string; edge: string } {
  return luminance(fill) < 0.28 ? { ink: '#ffffff', edge: blend(fill, '#031417', 0.42) } : { ink: '#06242a', edge: blend(fill, '#ffffff', 0.5) };
}

/** A color moved towards another one (t = 0..1), for highlights. Both as #rrggbb. */
export function blend(a: string, b: string, t: number): string {
  const parse = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [from, to] = [parse(a), parse(b)];
  return `#${from.map((v, i) => Math.round(v + (to[i]! - v) * t).toString(16).padStart(2, '0')).join('')}`;
}
