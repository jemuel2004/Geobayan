import clsx from 'clsx';
import { Info } from 'lucide-react';
import type { ReactNode } from 'react';

/** Small (i) with a tooltip on hover/focus: keeps explanations available without crowding the page. */
export function InfoTip({ children, label = 'More information', className }: { children: ReactNode; label?: string; className?: string }) {
  return (
    <span className={clsx('group relative inline-flex align-middle', className)}>
      <button
        type="button"
        aria-label={label}
        // The padding (cancelled by the negative margin) gives the 16px icon a 32px tap area without moving it.
        className="-m-2 rounded-full p-2 text-stone-400 transition hover:text-brand-600 focus-visible:outline-2 focus-visible:outline-brand-400"
      >
        <Info className="size-4" />
      </button>
      {/* display:none while hidden, so the tooltip never widens the page (sideways scroll on phones). */}
      <span
        role="tooltip"
        className="pointer-events-none absolute left-1/2 top-full z-40 mt-2 hidden w-64 -translate-x-1/2 rounded-xl bg-brand-950 px-3 py-2 text-xs font-normal leading-relaxed text-white/90 shadow-lift [animation:fade-in_150ms_ease-out_both] group-focus-within:block group-hover:block"
      >
        {children}
      </span>
    </span>
  );
}
