'use client';

import clsx from 'clsx';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, ChevronDown } from 'lucide-react';
import type { SelectHTMLAttributes } from 'react';

/** A select that reads as a line of text, as wide as its chosen option. boxed gives it an edge, for use outside a panel. */
export function TextSelect({ label, boxed, className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { label: string; boxed?: boolean }) {
  return (
    <span className={clsx('relative inline-flex min-w-0 items-center', className)}>
      <select
        aria-label={label}
        className={clsx(
          'h-9 max-w-full cursor-pointer appearance-none truncate rounded-lg pl-2 pr-7 text-[13px] font-semibold text-ink [field-sizing:content] focus-visible:outline-2 focus-visible:outline-brand-400 pointer-coarse:h-11 [&>optgroup]:bg-surface [&>option]:bg-surface',
          boxed ? 'bg-surface pl-3 pr-8 ring-1 ring-inset ring-stone-200 hover:ring-stone-300' : 'bg-transparent hover:bg-sand-100',
        )}
        {...rest}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2 size-4 text-stone-500" aria-hidden />
    </span>
  );
}

/** Turns a ranking around. */
export function SortButton({ fewestFirst, onChange, className }: { fewestFirst: boolean; onChange: (fewestFirst: boolean) => void; className?: string }) {
  const Icon = fewestFirst ? ArrowUpNarrowWide : ArrowDownWideNarrow;
  return (
    <button
      type="button"
      onClick={() => onChange(!fewestFirst)}
      className={clsx('inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-stone-600 hover:bg-sand-100 hover:text-ink pointer-coarse:h-11', className)}
    >
      <Icon className="size-4" aria-hidden />
      {fewestFirst ? 'Fewest first' : 'Most first'}
    </button>
  );
}
