'use client';

import { useRouter } from 'next/navigation';
import { SearchBox } from './search-box';

/** Search barangays, cities and facilities; results open on the map. */
export function HeroSearch({ className }: { className?: string }) {
  const router = useRouter();
  return (
    <SearchBox
      id="hero-search"
      label="Search a barangay, city or facility"
      placeholder="Barangay, city or facility"
      button="Search"
      onPick={(hit) => router.push(hit.kind === 'area' ? `/explore?area=${hit.area.psgcCode}` : `/explore?facility=${hit.facility.id}`)}
      onEnter={(text) => router.push(text ? `/explore?q=${encodeURIComponent(text)}` : '/explore')}
      className={className}
    />
  );
}
