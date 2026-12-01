import type { ReactNode } from 'react';
import { TopoLines } from '@/components/decor/topo-lines';

/**
 * Dark ocean band that opens inner public pages (the header floats over it). Plain type on the brand color with a faint
 * contour pattern; the title is not animated, so it shows at once.
 */
export function PageHero({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="relative overflow-hidden bg-brand-950 pb-20 pt-28 text-white sm:pt-32">
      <TopoLines className="absolute inset-0 h-full w-full text-white/[0.045]" animate={false} />
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
        <p className="text-sm font-semibold text-sun-300">{eyebrow}</p>
        <h1 className="mt-3 max-w-3xl text-4xl font-semibold leading-[1.05] tracking-[-0.02em] sm:text-5xl">{title}</h1>
        {description ? <p className="mt-4 max-w-xl text-lg leading-relaxed text-white/70">{description}</p> : null}
        {children}
      </div>
    </section>
  );
}
