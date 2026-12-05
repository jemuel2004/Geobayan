import clsx from 'clsx';
import type { ReactNode } from 'react';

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
}: {
  title?: string;
  items: LegendItem[];
  note?: ReactNode;
  className?: string;
  variant?: 'overlay' | 'inline';
}) {
  if (!items.length) return null;
  const inline = variant === 'inline';
  return (
    <div
      className={clsx(
        'text-xs text-stone-700',
        inline ? '' : 'pointer-events-auto rounded-xl border border-stone-200/80 bg-white/90 px-3 py-2.5 shadow-soft backdrop-blur',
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
                item.shape === 'ring' ? 'border-2 bg-transparent' : 'ring-2 ring-white',
              )}
              style={item.shape === 'ring' ? { borderColor: item.color } : { background: item.color }}
            />
            <span>{item.label}</span>
          </li>
        ))}
      </ul>
      {note ? <p className={clsx('mt-1.5 text-[11px] text-stone-500', !inline && 'max-w-56 max-sm:hidden')}>{note}</p> : null}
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
    'bottom-left': 'bottom-8 left-3',
    'top-right': 'right-12 top-3',
    // Above the attribution button, which grows to 32px on touch screens.
    'bottom-right': 'bottom-8 right-3 pointer-coarse:bottom-14',
  }[position];
  return <div className={clsx('pointer-events-none absolute z-10 flex flex-col gap-2', pos, className)}>{children}</div>;
}
