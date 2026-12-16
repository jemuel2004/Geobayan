import clsx from 'clsx';
import type { ReactNode } from 'react';
import { CountUp } from '@/components/motion/count-up';
import type { Accent } from './icon-tile';

/** A quiet icon color per accent (the icon only helps recognition; the number carries the tile). */
const ICON_COLOR: Record<Accent, string> = {
  ocean: 'text-brand-500',
  coral: 'text-coral-500',
  sun: 'text-sun-600',
  leaf: 'text-leaf-500',
  ube: 'text-ube-500',
  sand: 'text-stone-400',
};

/**
 * Stat tile: label, value (animated when numeric; proportional figures in the UI sans), optional context line and a
 * small icon. Not interactive, so it does not move on hover.
 */
export function StatTile({
  label,
  value,
  format,
  sub,
  icon,
  accent = 'ocean',
  className,
}: {
  label: string;
  value: number | null | undefined | ReactNode;
  format?: (n: number) => string;
  sub?: ReactNode;
  icon?: ReactNode;
  accent?: Accent;
  className?: string;
}) {
  const numeric = typeof value === 'number' || value === null || value === undefined;
  return (
    <div className={clsx('rounded-2xl border border-sand-200 bg-surface p-4 sm:p-5', className)}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm text-stone-600">{label}</p>
        {icon ? (
          <span aria-hidden className={clsx('shrink-0 [&_svg]:size-[18px]', ICON_COLOR[accent])}>
            {icon}
          </span>
        ) : null}
      </div>
      <p className="tabular mt-1.5 font-display text-[28px] font-semibold leading-none text-ink">
        {numeric ? <CountUp value={value as number | null | undefined} format={format} /> : value}
      </p>
      {sub ? <p className="mt-2 text-[13px] leading-snug text-stone-500">{sub}</p> : null}
    </div>
  );
}
