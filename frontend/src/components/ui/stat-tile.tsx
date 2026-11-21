import clsx from 'clsx';
import type { ReactNode } from 'react';
import { CountUp } from '@/components/motion/count-up';
import { IconTile, type Accent } from './icon-tile';

/**
 * Stat tile: colored icon, label, value (animated when numeric; proportional
 * figures in the UI sans), optional context line.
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
    <div
      className={clsx(
        'group flex items-start gap-4 rounded-2xl border border-stone-200/80 bg-white p-5 shadow-soft transition duration-300 hover:-translate-y-0.5 hover:shadow-lift',
        className,
      )}
    >
      {icon ? <IconTile icon={icon} accent={accent} size="lg" /> : null}
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-stone-500">{label}</p>
        <p className="mt-1 text-[26px] font-semibold leading-tight text-ink">
          {numeric ? <CountUp value={value as number | null | undefined} format={format} /> : value}
        </p>
        {sub ? <p className="mt-1 truncate text-xs text-stone-500">{sub}</p> : null}
      </div>
    </div>
  );
}
