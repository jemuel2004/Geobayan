import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { PageHero } from '@/components/layout/page-hero';
import { Reveal } from '@/components/motion/reveal';

export const metadata: Metadata = { title: 'About and methodology' };

/** A numbered methodology section: the number orders the reading, no decoration needed. */
function Section({ n, title, children, className }: { n: string; title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`h-full rounded-2xl bg-white p-6 shadow-soft ring-1 ring-sand-200 sm:p-8 ${className ?? ''}`}>
      <p className="tabular font-display text-sm font-semibold text-brand-600">{n}</p>
      <h2 className="mt-2 text-xl font-semibold text-ink">{title}</h2>
      <div className="mt-3 space-y-2.5 text-[15px] leading-relaxed text-stone-600">{children}</div>
    </section>
  );
}

export default function AboutPage() {
  return (
    <div>
      <PageHero
        eyebrow="About GeoBayan"
        title="Where services are, and who can reach them."
        description="A GIS decision-support tool that helps LGUs find communities that may be underserved."
      />

      <div className="relative z-10 mx-auto -mt-10 grid max-w-6xl gap-5 px-4 pb-24 sm:px-6 md:grid-cols-2">
        <Reveal>
          <Section n="01" title="What the map shows">
            <p>
              Facilities come from published datasets such as OpenStreetMap and LGU inventories. Boundaries follow the PSGC, and
              population comes from PSA census results.
            </p>
            <p>Area shading compares facilities per 10,000 residents among the areas on screen.</p>
          </Section>
        </Reveal>
        <Reveal delay={80}>
          <Section n="02" title="How access is measured">
            <p>
              For each barangay we measure the straight-line distance to the nearest operational facility of a type and compare it
              with a service radius.
            </p>
            <p>
              Supply relative to population uses the two-step floating catchment area method (2SFCA): each facility&apos;s capacity
              is shared among everyone within its radius.
            </p>
          </Section>
        </Reveal>
        <Reveal>
          <Section n="03" title="Finding underserved areas">
            <p>
              The Underserved Index (0 to 1) combines distance to the nearest facility, supply against a planning threshold, and
              population size.
            </p>
            <p>Weights and thresholds are set by the LGU and shown with every result. Barangays are grouped into high, moderate and low need.</p>
          </Section>
        </Reveal>
        <Reveal delay={80}>
          <Section n="04" title="Limitations">
            <ul className="space-y-2">
              {[
                'Straight-line distance understates travel along roads, rivers and hills.',
                'Each barangay is represented by a single point.',
                'Open data may be incomplete; "verified" facilities were confirmed by the LGU.',
                'Planning thresholds are defaults: check them against current national standards.',
              ].map((t) => (
                <li key={t} className="flex gap-3">
                  <span aria-hidden className="mt-[0.6rem] h-px w-3 shrink-0 bg-stone-400" />
                  {t}
                </li>
              ))}
            </ul>
          </Section>
        </Reveal>
        <Reveal className="md:col-span-2">
          <Section n="05" title="Attribution">
            <p>
              Map data © OpenStreetMap contributors, under the Open Database License (ODbL). Other sources and their licenses are
              listed on the Open data page.
            </p>
          </Section>
        </Reveal>
      </div>
    </div>
  );
}
