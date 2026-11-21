import clsx from 'clsx';
import type { ReactNode } from 'react';

export type Accent = 'ocean' | 'coral' | 'sun' | 'leaf' | 'ube' | 'sand';

const SOFT: Record<Accent, string> = {
  ocean: 'bg-brand-50 text-brand-600 ring-brand-100',
  coral: 'bg-coral-50 text-coral-600 ring-coral-100',
  sun: 'bg-sun-50 text-sun-700 ring-sun-100',
  leaf: 'bg-leaf-50 text-leaf-600 ring-leaf-100',
  ube: 'bg-ube-50 text-ube-600 ring-ube-100',
  sand: 'bg-sand-100 text-stone-600 ring-sand-200',
};

const SOLID: Record<Accent, string> = {
  ocean: 'bg-gradient-to-br from-brand-400 to-brand-700 text-white shadow-brand-700/30',
  coral: 'bg-gradient-to-br from-coral-300 to-coral-600 text-white shadow-coral-600/30',
  sun: 'bg-gradient-to-br from-sun-300 to-sun-600 text-brand-950 shadow-sun-600/30',
  leaf: 'bg-gradient-to-br from-leaf-300 to-leaf-600 text-white shadow-leaf-600/30',
  ube: 'bg-gradient-to-br from-ube-300 to-ube-600 text-white shadow-ube-600/30',
  sand: 'bg-gradient-to-br from-stone-400 to-stone-700 text-white shadow-stone-700/30',
};

const SIZE = {
  sm: 'size-8 rounded-lg [&_svg]:size-4',
  md: 'size-10 rounded-xl [&_svg]:size-5',
  lg: 'size-12 rounded-2xl [&_svg]:size-6',
};

/** Colored square holding an icon (soft tint, or a solid gradient for page headers). */
export function IconTile({
  icon,
  accent = 'ocean',
  size = 'md',
  solid = false,
  className,
}: {
  icon: ReactNode;
  accent?: Accent;
  size?: keyof typeof SIZE;
  solid?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={clsx(
        'inline-flex shrink-0 items-center justify-center',
        SIZE[size],
        solid ? clsx(SOLID[accent], 'shadow-lg') : clsx(SOFT[accent], 'ring-1 ring-inset'),
        className,
      )}
    >
      {icon}
    </span>
  );
}
