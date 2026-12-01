'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import useSWR from 'swr';
import { api } from '@/lib/api';
import { formatDistance } from '@/lib/format';
import { SERIES } from '@/lib/palette';

const NearestMap = dynamic(() => import('./nearest-map').then((m) => m.NearestMap), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-sand-100" />,
});

/** The example starts at a public building most Filipinos can picture. */
const ORIGIN = { name: 'Quezon City Hall', lat: 14.6467, lng: 121.05 };

/** One row per service, colored like the map's default highlights: health, education, safety. */
const SERVICES = [
  { category: 'health_center', label: 'Health center', color: SERIES[0] },
  { category: 'hospital', label: 'Hospital', color: SERIES[0] },
  { category: 'school', label: 'School', color: SERIES[1] },
  { category: 'police', label: 'Police station', color: SERIES[2] },
  { category: 'fire_station', label: 'Fire station', color: SERIES[2] },
];

interface Nearest {
  id: number;
  name: string | null;
  categoryName: string;
  distanceM: number;
  lat: number;
  lon: number;
}

/**
 * The portal's main question answered with live data: the nearest service of each kind from one place, on a small
 * map and as a ranked list. Every figure comes from the published datasets (GET /public/nearest).
 */
export function NearestPreview() {
  const { data, error } = useSWR('home:nearest-preview', () =>
    Promise.all(
      SERVICES.map((s) =>
        api<{ data: Nearest[] }>(`/public/nearest?lat=${ORIGIN.lat}&lng=${ORIGIN.lng}&category=${s.category}&limit=1`).then((r) => ({ ...s, hit: r.data[0] ?? null })),
      ),
    ),
    { revalidateOnFocus: false },
  );
  const rows = (data ?? []).filter((r) => r.hit).sort((a, b) => a.hit!.distanceM - b.hit!.distanceM);
  const points = rows.map((r) => ({ lat: r.hit!.lat, lng: r.hit!.lon, color: r.color }));

  if (error) return null;
  return (
    <figure className="overflow-hidden rounded-2xl bg-white text-ink shadow-[0_30px_60px_-30px_rgb(0_0_0/0.55)] ring-1 ring-black/5">
      <div className="relative h-48 sm:h-56">
        <NearestMap origin={ORIGIN} points={points} className="h-full w-full" />
      </div>
      <figcaption className="flex items-baseline justify-between gap-3 border-b border-sand-200 px-5 pb-3 pt-4">
        <span>
          <span className="block text-[15px] font-semibold">Nearest services</span>
          <span className="block text-[13px] text-stone-500">from {ORIGIN.name}</span>
        </span>
        <span className="text-xs text-stone-400">Straight-line distance</span>
      </figcaption>
      <ol className="divide-y divide-sand-100">
        {data
          ? rows.map((r) => (
              <li key={r.category} className="flex items-center gap-3 px-5 py-2.5">
                <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: r.color }} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">{r.label}</span>
                  <span className="block truncate text-sm font-medium">{r.hit!.name ?? `Unnamed ${r.hit!.categoryName.toLowerCase()}`}</span>
                </span>
                <span className="tabular shrink-0 text-sm font-semibold">{formatDistance(r.hit!.distanceM)}</span>
              </li>
            ))
          : SERVICES.map((s) => (
              <li key={s.category} className="flex items-center gap-3 px-5 py-3" aria-hidden>
                <span className="size-2.5 rounded-full bg-sand-200" />
                <span className="h-3.5 flex-1 animate-pulse rounded bg-sand-100" />
              </li>
            ))}
      </ol>
      <div className="border-t border-sand-200 px-5 py-3">
        <Link href="/explore" className="-my-2 inline-flex py-2 text-sm font-semibold text-brand-700 hover:text-brand-800 hover:underline">
          Try it from your own location →
        </Link>
      </div>
    </figure>
  );
}
