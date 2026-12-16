'use client';

import clsx from 'clsx';
import { LocateFixed } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useMemo, useRef, useState } from 'react';
import useSWR from 'swr';
import type { Place } from '@/components/map/numbered-pins';
import { Button, ButtonLink } from '@/components/ui/button';
import { LoadProblem } from '@/components/ui/load-problem';
import { errorMessage, insist } from '@/lib/api';
import { formatDistance } from '@/lib/format';
import { useCameNear } from '@/lib/hooks';

const NearestMap = dynamic(() => import('./nearest-map').then((m) => m.NearestMap), { ssr: false });

/** The example starts at a public building most Filipinos can picture. */
const CITY_HALL = { name: 'Quezon City Hall', lat: 14.6467, lon: 121.05 };

const SERVICES = [
  { category: 'health_center', label: 'Health center' },
  { category: 'hospital', label: 'Hospital' },
  { category: 'school', label: 'School' },
  { category: 'police', label: 'Police station' },
  { category: 'fire_station', label: 'Fire station' },
];

interface Nearest {
  id: number;
  name: string | null;
  categoryName: string;
  distanceM: number;
  lat: number;
  lon: number;
}

const NONE: Place[] = [];
/** Farther than this from everything that is mapped, the visitor is not in the country. */
const ABROAD_M = 80_000;

const nearestOfEach = async ({ lat, lon }: Place) => {
  const all = await Promise.all(
    SERVICES.map((s) =>
      insist<{ data: Nearest[] }>(`/public/nearest?lat=${lat.toFixed(5)}&lng=${lon.toFixed(5)}&category=${s.category}&limit=1`).then((r) => ({ ...s, hit: r.data[0] })),
    ),
  );
  return all.filter((s): s is typeof s & { hit: Nearest } => Boolean(s.hit)).sort((a, b) => a.hit.distanceM - b.hit.distanceM);
};

/**
 * "Know what's near", answered on the spot with live data: the closest service of each kind from one place, first an
 * example, then the visitor's own location.
 */
export function NearestPreview() {
  const [origin, setOrigin] = useState<Place & { name: string }>(CITY_HALL);
  const [locating, setLocating] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // Far below the top of the page: the map and its data are loaded for those who scroll down to it.
  const section = useRef<HTMLElement>(null);
  const near = useCameNear(section);
  const { data: rows, error } = useSWR(near ? ['home:nearest', origin.lat, origin.lon] : null, () => nearestOfEach(origin), { revalidateOnFocus: false, keepPreviousData: true });
  const places = useMemo(() => rows?.map((r) => ({ lat: r.hit.lat, lon: r.hit.lon })) ?? NONE, [rows]);

  const locate = () => {
    const done = (message: string | null) => {
      setNote(message);
      setLocating(false);
    };
    const denied = () => done('Your browser did not share the location. You can choose a place on the map instead.');
    if (!navigator.geolocation) return denied();
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        const here = { name: 'your location', lat: coords.latitude, lon: coords.longitude };
        try {
          const found = await nearestOfEach(here);
          if (!found.length || found[0]!.hit.distanceM > ABROAD_M) return done(`You seem to be outside the Philippines, so this stays at ${origin.name}.`);
          setOrigin(here);
          done(null);
        } catch (err) {
          done(errorMessage(err));
        }
      },
      denied,
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  return (
    <section ref={section} className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:py-28">
      <div className="grid gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:grid-rows-[auto_1fr]">
        <div>
          <h2 className="text-balance text-3xl font-semibold leading-[1.1] text-ink sm:text-[44px]">Know what’s near.</h2>
          <p className="mt-4 max-w-md text-[17px] leading-relaxed text-stone-600">
            The closest service of each kind, from any point in the country. This is {origin.name}.
          </p>
        </div>

        <div className="relative h-[min(88vw,420px)] overflow-hidden rounded-3xl ring-1 ring-sand-200 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:h-full lg:min-h-[500px]">
          {near ? <NearestMap origin={origin} places={places} className="h-full w-full" /> : null}
        </div>

        <div>
          {error ? <LoadProblem error={error} className="mb-6" /> : null}
          <ol className={clsx('border-t border-sand-200', error && !rows && 'hidden')}>
            {SERVICES.map((s, i) => {
              const row = rows?.[i];
              if (rows && !row) return null;
              return (
                <li key={row?.category ?? s.category} className="flex items-center gap-4 border-b border-sand-200 py-3">
                  <span aria-hidden className="tabular grid size-7 shrink-0 place-items-center rounded-full bg-brand-700 text-[13px] font-bold text-white dark:bg-sun-300 dark:text-brand-950">
                    {i + 1}
                  </span>
                  {row ? (
                    <>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold text-ink">{row.hit.name ?? `Unnamed ${row.hit.categoryName.toLowerCase()}`}</span>
                        <span className="block text-sm text-stone-500">{row.label}</span>
                      </span>
                      <span className="tabular shrink-0 text-[15px] font-semibold text-ink">{formatDistance(row.hit.distanceM)}</span>
                    </>
                  ) : (
                    <span className="h-4 flex-1 animate-pulse rounded bg-sand-200" />
                  )}
                </li>
              );
            })}
          </ol>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button size="lg" loading={locating} icon={<LocateFixed className="size-[18px]" aria-hidden />} onClick={locate}>
              Use my location
            </Button>
            <ButtonLink href="/explore" size="lg" variant="secondary">
              Choose on the map
            </ButtonLink>
          </div>
          <p role="status" className="mt-3 min-h-5 text-sm text-stone-600">
            {note ?? 'Distances are in a straight line.'}
          </p>
        </div>
      </div>
    </section>
  );
}
