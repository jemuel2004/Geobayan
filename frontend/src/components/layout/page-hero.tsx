import type { ReactNode } from 'react';
import { TopoLines } from '@/components/decor/topo-lines';
import { Reveal } from '@/components/motion/reveal';

/** Dark ocean band that opens inner public pages (the header floats over it). */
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
    <section className="relative overflow-hidden bg-brand-950 pb-24 pt-32 text-white">
      <div aria-hidden className="absolute -right-24 -top-24 size-[420px] rounded-full bg-brand-500/25 blur-3xl" />
      <div aria-hidden className="absolute -bottom-32 left-1/4 size-[360px] rounded-full bg-ube-500/20 blur-3xl" />
      <TopoLines className="absolute inset-0 h-full w-full text-white/[0.07]" />
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
        <Reveal>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sun-300">{eyebrow}</p>
        </Reveal>
        <Reveal delay={80}>
          <h1 className="mt-3 max-w-3xl text-4xl font-semibold leading-[1.05] sm:text-5xl">{title}</h1>
        </Reveal>
        {description ? (
          <Reveal delay={160}>
            <p className="mt-4 max-w-xl text-base text-white/65">{description}</p>
          </Reveal>
        ) : null}
        {children}
      </div>
    </section>
  );
}
