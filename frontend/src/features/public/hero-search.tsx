'use client';

import { Building2, MapPin, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { useApi } from '@/lib/api';
import { LEVEL_LABEL } from '@/lib/format';
import { useDebounced } from '@/lib/hooks';
import type { AreaOption } from '@/lib/types';

interface FacilityHit {
  id: number;
  name: string | null;
  categoryName: string;
  municipalityName: string | null;
}

/** Search barangays, cities and facilities; results open on the map. */
export function HeroSearch() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [focused, setFocused] = useState(false);
  const term = useDebounced(q.trim(), 250);
  const enabled = term.length >= 2;
  const { data: areas } = useApi<{ data: AreaOption[] }>(enabled ? `/public/boundaries/search?q=${encodeURIComponent(term)}` : null);
  const { data: facilities } = useApi<{ data: FacilityHit[] }>(enabled ? `/public/facilities/search?q=${encodeURIComponent(term)}` : null);
  const areaHits = (areas?.data ?? []).slice(0, 4);
  const facilityHits = (facilities?.data ?? []).slice(0, 4);
  const showResults = focused && enabled && (areaHits.length > 0 || facilityHits.length > 0);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    router.push(q.trim() ? `/explore?q=${encodeURIComponent(q.trim())}` : '/explore');
  };

  return (
    <div className="relative mt-8 max-w-xl">
      <form role="search" onSubmit={submit} className="flex items-center gap-2 rounded-xl bg-white p-1.5 ring-1 ring-white/10 focus-within:ring-2 focus-within:ring-sun-300">
        <Search className="ml-2.5 size-5 shrink-0 text-stone-400" aria-hidden />
        <input
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          placeholder="Search a barangay, city or facility"
          aria-label="Search a barangay, city or facility"
          className="h-11 min-w-0 flex-1 bg-transparent text-[15px] text-ink placeholder:text-stone-400 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        <button type="submit" className="h-11 shrink-0 rounded-lg bg-brand-600 px-5 text-sm font-semibold text-white transition hover:bg-brand-700">
          Search
        </button>
      </form>
      {showResults ? (
        <div className="absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-2xl border border-stone-200 bg-white text-ink shadow-lift animate-fade-in">
          {areaHits.map((a) => (
            <button
              key={a.psgcCode}
              type="button"
              onMouseDown={() => router.push(`/explore?area=${a.psgcCode}`)}
              className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-sand-50"
            >
              <MapPin className="size-4 text-brand-500" aria-hidden />
              <span className="flex-1 truncate text-sm font-semibold">{a.name}</span>
              <span className="text-xs text-stone-400">{LEVEL_LABEL[a.level]}</span>
            </button>
          ))}
          {facilityHits.map((f) => (
            <button
              key={f.id}
              type="button"
              onMouseDown={() => router.push(`/explore?facility=${f.id}`)}
              className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-sand-50"
            >
              <Building2 className="size-4 text-coral-500" aria-hidden />
              <span className="flex-1 truncate text-sm font-semibold">{f.name}</span>
              <span className="truncate text-xs text-stone-400">{f.categoryName}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
