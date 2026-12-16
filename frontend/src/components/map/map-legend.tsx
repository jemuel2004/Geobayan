import clsx from 'clsx';
import type { ReactNode } from 'react';
import { legendFor, type Classification } from '@/lib/classify';

/** How the colors of shaded areas look on the map (useShadingTint): how much of them covers the ground, and its color. */
export interface Tint {
  cover: number;
  ground: string;
  /** The areas stand up at the moment. */
  standing: boolean;
  zoom: number;
}
const seenAs = (color: string, tint?: Tint) => (tint && tint.cover < 1 ? `color-mix(in srgb, ${color} ${tint.cover * 100}%, ${tint.ground})` : color);

export interface LegendItem {
  label: string;
  color: string;
  shape?: 'dot' | 'square' | 'ring';
}

/**
 * Map legend: swatch beside the label; text always in ink colors, never the
 * series color. "overlay" floats on large maps; "inline" sits below smaller
 * maps so it never hides the data.
 */
export function MapLegend({
  title,
  items,
  note,
  className,
  variant = 'overlay',
  tint,
}: {
  title?: string;
  items: LegendItem[];
  note?: ReactNode;
  className?: string;
  variant?: 'overlay' | 'inline';
  tint?: Tint;
}) {
  if (!items.length) return null;
  const inline = variant === 'inline';
  return (
    <div
      className={clsx(
        'text-xs text-stone-700',
        inline ? '' : 'pointer-events-auto rounded-xl border border-stone-200/80 bg-surface/90 px-3 py-2.5 shadow-soft backdrop-blur',
        className,
      )}
    >
      {title ? <p className={clsx('font-semibold text-stone-900', inline ? 'mb-1' : 'mb-1.5')}>{title}</p> : null}
      <ul className={inline ? 'flex flex-wrap gap-x-4 gap-y-1' : 'space-y-1'}>
        {items.map((item) => (
          <li key={item.label} className="flex items-center gap-2">
            <span
              aria-hidden
              className={clsx(
                'inline-block shrink-0',
                item.shape === 'square' ? 'size-3 rounded-[3px]' : 'size-3 rounded-full',
                item.shape === 'ring' ? 'border-2 bg-transparent' : 'ring-2 ring-surface',
              )}
              style={item.shape === 'ring' ? { borderColor: item.color } : { background: item.shape === 'square' ? seenAs(item.color, tint) : item.color }}
            />
            <span>{item.label}</span>
          </li>
        ))}
      </ul>
      {note ? <p className={clsx('mt-1.5 text-[11px] text-stone-500', !inline && 'max-w-56 max-sm:hidden')}>{note}</p> : null}
    </div>
  );
}

/**
 * The classes of a shaded map as one bar with the limits between the colors: what five rows of text would say, in the
 * space of two. Screen readers get the rows.
 */
export function RampLegend({
  title,
  classes,
  format,
  note,
  tint,
}: {
  title: string;
  classes: Classification;
  format: (n: number) => string;
  note?: ReactNode;
  tint?: Tint;
}) {
  if (classes.min === null || classes.max === null) return null;
  const { colors, breaks } = classes;
  return (
    <div className="pointer-events-auto w-56 rounded-xl bg-surface/90 px-3 pb-2 pt-2.5 text-xs text-stone-700 shadow-soft ring-1 ring-stone-200/80 backdrop-blur">
      <p className="font-semibold leading-snug text-ink">{title}</p>
      <div aria-hidden className="mt-2">
        <div className="flex gap-px overflow-hidden rounded-[4px]">
          {colors.map((c) => (
            <span key={c} className="h-2.5 flex-1" style={{ background: seenAs(c, tint) }} />
          ))}
        </div>
        <div className="tabular relative mt-1 h-4 text-[11px] text-stone-600">
          {breaks.length ? (
            breaks.map((b, i) => (
              <span key={b} className="absolute -translate-x-1/2" style={{ left: `${((i + 1) / colors.length) * 100}%` }}>
                {format(b)}
              </span>
            ))
          ) : (
            <span>{classes.min === classes.max ? format(classes.min) : `${format(classes.min)} to ${format(classes.max)}`}</span>
          )}
        </div>
      </div>
      <ul className="sr-only">
        {legendFor(classes, format).map((item) => (
          <li key={item.label}>{item.label}</li>
        ))}
      </ul>
      {note ? <p className="text-[11px] leading-snug text-stone-500">{note}</p> : null}
    </div>
  );
}

/** Row of inline legends below a map. */
export function LegendBar({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-x-8 gap-y-3 border-t border-stone-100 px-4 py-3">{children}</div>;
}

export function MapOverlay({
  position,
  className,
  children,
}: {
  position: 'top-left' | 'bottom-left' | 'top-right' | 'bottom-right';
  className?: string;
  children: ReactNode;
}) {
  const pos = {
    'top-left': 'left-3 top-3',
    // The page may cover the left and the bottom of a map with panels of its own.
    'bottom-left': 'bottom-[calc(var(--map-bottom,0px)+0.75rem)] left-[calc(var(--map-left,0px)+0.75rem)]',
    'top-right': 'right-12 top-3',
    // Above the scale and the credits, whose button grows to 32px on touch screens.
    'bottom-right': 'bottom-[calc(var(--map-bottom,0px)+2.75rem)] right-2.5 pointer-coarse:bottom-[calc(var(--map-bottom,0px)+3.25rem)]',
  }[position];
  return <div className={clsx('pointer-events-none absolute z-10 flex flex-col gap-2', pos, className)}>{children}</div>;
}
