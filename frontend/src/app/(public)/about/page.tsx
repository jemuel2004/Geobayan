import { Copyright, Map as MapIcon, Radar, Target, TriangleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { PageHero } from '@/components/layout/page-hero';
import { Reveal } from '@/components/motion/reveal';
import { IconTile, type Accent } from '@/components/ui/icon-tile';

export const metadata: Metadata = { title: 'About and methodology' };

function Section({ icon, accent, title, children, className }: { icon: ReactNode; accent: Accent; title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`h-full rounded-3xl bg-white p-6 shadow-soft ring-1 ring-stone-200/70 sm:p-7 ${className ?? ''}`}>
      <IconTile icon={icon} accent={accent} size="lg" />
      <h2 className="mt-5 text-xl font-semibold text-ink">{title}</h2>
      <div className="mt-2 space-y-2 text-[15px] leading-relaxed text-stone-600">{children}</div>
    </section>
  );
}

export default function AboutPage() {
  return (
    <div>
      <PageHero
        eyebrow="About GeoBayan"
        title={
          <>
            Where services are, <span className="text-gradient">who can reach them.</span>
          </>
        }
        description="A GIS decision-support tool that helps LGUs find communities that may be underserved."
      />

      <div className="relative z-10 mx-auto -mt-10 grid max-w-6xl gap-5 px-4 pb-24 sm:px-6 md:grid-cols-2">
        <Reveal>
          <Section icon={<MapIcon />} accent="ocean" title="What the map shows">
            <p>
              Facilities come from published datasets such as OpenStreetMap and LGU inventories. Boundaries follow the PSGC, and
              population comes from PSA census results.
            </p>
            <p>Area shading compares facilities per 10,000 residents among the areas on screen.</p>
          </Section>
        </Reveal>
        <Reveal delay={100}>
          <Section icon={<Radar />} accent="leaf" title="How access is measured">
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
          <Section icon={<Target />} accent="coral" title="Finding underserved areas">
            <p>
              The Underserved Index (0 to 1) combines distance to the nearest facility, supply against a planning threshold, and
              population size.
            </p>
            <p>Weights and thresholds are set by the LGU and shown with every result. Barangays are grouped into high, moderate and low need.</p>
          </Section>
        </Reveal>
        <Reveal delay={100}>
          <Section icon={<TriangleAlert />} accent="sun" title="Limitations">
            <ul className="space-y-1.5">
              {[
                'Straight-line distance understates travel along roads, rivers and hills.',
                'Each barangay is represented by a single point.',
                'Open data may be incomplete; "verified" facilities were confirmed by the LGU.',
                'Planning thresholds are defaults: check them against current national standards.',
              ].map((t) => (
                <li key={t} className="flex gap-2.5">
                  <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-sun-500" />
                  {t}
                </li>
              ))}
            </ul>
          </Section>
        </Reveal>
        <Reveal className="md:col-span-2">
          <Section icon={<Copyright />} accent="ube" title="Attribution">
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
