import { ArrowRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import island from '@/components/access/guimaras.json';
import { InfoTip } from '@/components/ui/info-tip';
import { AboutStory, type AccessFacts } from '@/features/public/about-story';
import { ScoreExample } from '@/features/public/score-example';
import { formatDate } from '@/lib/format';
import { publicPage } from '@/lib/site';

export const metadata: Metadata = publicPage('/about');

const { barangays, hospitals, radiusM } = island;
const people = (list: typeof barangays) => list.reduce((sum, b) => sum + b.people, 0);
const near = barangays.filter((b) => b.m <= radiusM);
const ownCities = new Set(barangays.map((b) => b.city));

const facts: AccessFacts = {
  code: island.code,
  place: island.name,
  date: formatDate(island.asOf, false),
  censusYear: island.censusYear,
  radiusKm: radiusM / 1000,
  barangays: barangays.length,
  within: near.length,
  share: people(near) / people(barangays),
  sharedBy: hospitals.find((h) => h.city === 'Nueva Valencia')!.people,
  across: barangays.filter((b) => !ownCities.has(hospitals[b.to].city)).length,
  rows: [...barangays].sort((a, b) => a.m - b.m).map((b) => ({ name: b.name, city: b.city, hospital: hospitals[b.to].name, m: b.m })),
};

const heading = 'text-balance text-3xl font-semibold leading-[1.1] text-ink sm:text-4xl sm:leading-[1.1]';

export default function AboutPage() {
  return (
    <div>
      <AboutStory facts={facts} />

      <section className="mx-auto max-w-7xl px-4 pb-16 pt-12 sm:px-6 lg:pb-24 lg:pt-16">
        <div className="grid gap-x-16 gap-y-4 lg:grid-cols-2">
          <h2 className={heading}>One score, from 0 to 1.</h2>
          <div className="text-[17px] leading-relaxed text-stone-600">
            <p className="max-w-lg">
              The Underserved Index puts three questions together: how far is the nearest facility, how much supply is left, and how many people live there? Move the sliders to see how.
            </p>
          </div>
        </div>
        <div className="mt-10">
          <ScoreExample />
        </div>
        <p className="mt-10 max-w-3xl text-[15px] leading-relaxed text-stone-600">
          This barangay is made up. A real score takes the average of several services, such as hospitals, schools and police stations. The weights and limits shown are the defaults: each LGU can set its own, and every result
          lists the ones it used.
          <InfoTip label="What happens without data">When a figure is missing, for example the population, its part is left out and the others count for more. Missing data never makes up a score.</InfoTip>
        </p>
      </section>

      <section className="border-t border-sand-200">
        <div className="mx-auto grid max-w-7xl gap-x-16 gap-y-14 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:py-24">
          <div>
            <h2 className={heading}>What the map shows</h2>
            <dl className="mt-7 border-t border-sand-300">
              <Row term="Facilities">From published datasets such as OpenStreetMap and LGU inventories.</Row>
              <Row term="Boundaries">Regions down to barangays, after the Philippine Standard Geographic Code (PSGC).</Row>
              <Row term="People">Census results of the Philippine Statistics Authority (PSA).</Row>
              <Row term="Shading">Facilities for every 10,000 residents, compared among the areas on the screen.</Row>
            </dl>
            <Link href="/data" className="group mt-6 inline-flex items-center gap-1.5 text-[15px] font-semibold text-ink underline-offset-4 hover:underline">
              Every source and its license
              <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>
          <div>
            <h2 className={heading}>Read the results with care</h2>
            <dl className="mt-7 border-t border-sand-300">
              <Row term="Straight lines">Distances do not follow roads, so real trips are longer.</Row>
              <Row term="One point">A single point stands for a whole barangay. Some people live much closer, others much farther.</Row>
              <Row term="Open data">It may be incomplete: a missing facility may only be missing from the map. “Verified” ones were confirmed by the LGU.</Row>
              <Row term="Thresholds">The planning thresholds are defaults. Check them against the current national standards.</Row>
            </dl>
          </div>
        </div>
      </section>

      <p className="mx-auto max-w-7xl px-4 pb-16 text-sm leading-relaxed text-stone-500 sm:px-6">
        Map data ©{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-ink">
          OpenStreetMap contributors
        </a>
        , under the Open Database License (ODbL). Mountains:{' '}
        <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-ink">
          Terrain Tiles
        </a>{' '}
        by Mapzen, SRTM and GMTED2010 terrain data courtesy of the U.S. Geological Survey. The other sources and their licenses are listed on the Open data page.
      </p>
    </div>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-6 gap-y-1 border-b border-sand-300 py-4 sm:grid-cols-[8.5rem_1fr]">
      <dt className="text-[17px] font-semibold leading-snug text-ink">{term}</dt>
      <dd className="text-[15px] leading-relaxed text-stone-600">{children}</dd>
    </div>
  );
}
