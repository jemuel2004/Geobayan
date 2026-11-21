'use client';

import clsx from 'clsx';
import type { ReactNode } from 'react';

/** Pill-shaped segmented control for switching views (e.g. Chart / Table). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  className,
  fill = false,
}: {
  value: T;
  options: { value: T; label: string; icon?: ReactNode }[];
  onChange: (v: T) => void;
  ariaLabel: string;
  className?: string;
  /** Stretch to the container width with equal segments. */
  fill?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={clsx(fill ? 'flex w-full' : 'inline-flex', 'rounded-full bg-sand-100 p-1 ring-1 ring-inset ring-sand-200', className)}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={clsx(
            'inline-flex items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-all',
            fill ? 'flex-1 justify-center py-1.5' : 'py-1',
            value === o.value ? 'bg-white text-brand-700 shadow-sm' : 'text-stone-500 hover:text-stone-800',
          )}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}
