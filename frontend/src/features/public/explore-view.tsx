'use client';

import { ChevronRight, Map as MapIcon, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useScrolledPast } from '@/components/decor/scroll-progress';
import { AREA_METRICS, useAreaShading, type AreaMetric } from '@/components/map/area-metrics';
import type { Land } from '@/components/map/camera';
import type { Place } from '@/components/map/numbered-pins';
import { useAreas } from '@/components/map/use-areas';
import { LoadProblem } from '@/components/ui/load-problem';
import { changeAddress } from '@/lib/address';
import { qs, useApi } from '@/lib/api';
import { PH_VIEW } from '@/lib/config';
import { placeName } from '@/lib/format';
import { settingValue, useCategories, useMediaQuery, usePublicConfig } from '@/lib/hooks';
import type { AreaDetail, AreaStatRow, AreaStatsSummary, FacilityDetail, Group, Level } from '@/lib/types';
import { ExploreFrame, SEARCH_PLACEHOLDER, searchFieldClass } from './explore-frame';
import { AreaRanking, Headline, NearestList, ServicePicker, Tabs, type NearestItem, type PlaceFigures } from './explore-panel';
import { FacilityCard } from './facility-card';
import { SearchResults } from './search-results';
import { usePlaceSearch, type Hit } from './use-place-search';

const AreaFacilityMap = dynamic(() => import('@/components/map/area-facility-map'), { ssr: false });

const NEXT_LEVEL: Record<Level, Level | null> = { region: 'province', province: 'municipality', municipality: 'barangay', barangay: null };
/** Farther than this from everything that is mapped, the starting point is not in the country. */
const ABROAD_M = 80_000;

type Tab = 'areas' | 'services' | 'nearest';
const TABS: { value: Tab; label: string }[] = [
  { value: 'areas', label: 'Areas' },
  { value: 'services', label: 'Services' },
  { value: 'nearest', label: 'Nearest' },
];

/**
 * What is open is in the address: ?area=, ?facility=, the picked services (?highlight=health,education; a free color
 * slot stays empty) and the measure (?by=). A search from the home page (?q=) is over with the first change.
 */
const go = (change: Partial<Record<'area' | 'facility' | 'highlight' | 'by', string | null>>, replace = false) => changeAddress({ q: null, ...change }, replace);

/** Phones: this much of the panel shows below the map at first (as --peek below). */
const PEEK = 220;
/** Phones: back up to the map, which the panel slides over. */
const toMap = () => window.scrollTo({ top: 0, behavior: 'smooth' });

/** Facilities by type of service, from numbers by category. */
function byGroup(byCategory: [string, number][], groupOf: Map<string, string>): Map<string, number> {
  const sums = new Map<string, number>();
  for (const [category, n] of byCategory) {
    const group = groupOf.get(category);
    if (group) sums.set(group, (sums.get(group) ?? 0) + n);
  }
  return sums;
}

export function ExploreView() {
  const params = useSearchParams();
  const { data: cfg } = usePublicConfig();
  const view = settingValue(cfg?.data, 'map.default_view', PH_VIEW);
  const { categories, groups } = useCategories(true);
  const isDesktop = useMediaQuery('(min-width: 1024px)');

  const areaCode = params.get('area');
  const facilityId = Number(params.get('facility')) || null;
  const picks = params.get('highlight') ?? '';
  const highlight = useMemo(() => [0, 1, 2].map((i) => picks.split(',')[i] || null), [picks]);
  const by = params.get('by');
  const metric: AreaMetric = by && by in AREA_METRICS ? (by as AreaMetric) : 'per10k';

  const [tab, setTab] = useState<Tab>('areas');
  const [pointed, setPointed] = useState<string | null>(null);
  const [focus, setFocus] = useState<Land | null>(null);
  const [flyTarget, setFlyTarget] = useState<{ lon: number; lat: number; zoom?: number; key?: number } | null>(null);
  const [unknownArea, setUnknownArea] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const about = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);

  // ---------------------------------------------------------------- services: only the picked ones count
  const typeGroups = useMemo(() => groups.filter((g) => categories.some((c) => c.groupCode === g.code)), [groups, categories]);
  const groupOf = useMemo(() => new Map(categories.map((c) => [c.code, c.groupCode])), [categories]);
  const picked = useMemo(() => highlight.map((code) => typeGroups.find((g) => g.code === code)).filter((g): g is Group => Boolean(g)), [highlight, typeGroups]);
  const pickedCategories = useMemo(() => {
    if (!picked.length) return undefined;
    const codes = new Set(picked.map((g) => g.code));
    return categories.filter((c) => codes.has(c.groupCode)).map((c) => c.code);
  }, [picked, categories]);
  const facilitiesName = picked.length === 1 ? `${picked[0]!.name.toLowerCase()} facilities` : picked.length ? 'selected facilities' : 'facilities';
  const metricLabel = picked.length && (metric === 'per10k' || metric === 'facilities') ? `${facilitiesName[0]!.toUpperCase()}${facilitiesName.slice(1)}${metric === 'per10k' ? ' per 10,000 people' : ''}` : undefined;

  // ---------------------------------------------------------------- the place
  // The loaded area can still be the previous one while the next loads: the panel and the camera use only a match.
  const { data: areaData, error: areaError } = useApi<{ data: AreaDetail }>(areaCode ? `/public/boundaries/${encodeURIComponent(areaCode)}` : null);
  const loadedArea = areaCode ? areaData?.data ?? null : null;
  const area = loadedArea?.psgcCode === areaCode ? loadedArea : null;
  const missing = areaError?.status === 404 || areaError?.status === 400;
  useEffect(() => {
    if (!missing || !areaCode) return;
    setUnknownArea(areaCode);
    go({ area: null }, true);
  }, [missing, areaCode]);

  // Which polygons to show: children of the selected area (siblings for a barangay). The previous area's stay on
  // screen until the next area is known.
  const boundaryQuery = useMemo(() => {
    if (!areaCode) return { level: 'region' as Level, parent: undefined };
    if (!loadedArea) return null;
    const next = NEXT_LEVEL[loadedArea.level];
    if (next) return { level: next, parent: loadedArea.psgcCode };
    return { level: 'barangay' as Level, parent: loadedArea.municipalityPsgc ?? loadedArea.parentPsgc ?? undefined };
  }, [areaCode, loadedArea]);
  const { areas: boundaries, error: areasError } = useAreas('public', boundaryQuery, pickedCategories);
  const areas = useMemo(() => boundaries?.features.map((f) => f.properties), [boundaries]);
  const shading = useAreaShading(boundaries, metric);

  const { data: regions, error: regionsError } = useApi<{ data: AreaStatRow[]; summary: AreaStatsSummary }>('/public/statistics?level=region');
  const problem = (missing ? undefined : areaError) ?? areasError ?? regionsError;
  const { counts, figures, country } = useMemo(() => {
    const total = (counted: Map<string, number>) => [...counted].reduce((sum, [group, n]) => (!picked.length || picked.some((g) => g.code === group) ? sum + n : sum), 0);
    const ofCountry = regions ? byGroup(regions.data.flatMap((r) => Object.entries(r.byCategory)), groupOf) : null;
    const country: PlaceFigures | null =
      regions && ofCountry ? { facilities: total(ofCountry), population: regions.summary.population, areaKm2: regions.summary.areaKm2, censusYear: regions.data[0]?.censusYear ?? null } : null;
    if (!areaCode) return { counts: ofCountry, figures: country, country };
    if (area) {
      const counts = byGroup(area.facilityCounts.map((c) => [c.categoryCode, c.count]), groupOf);
      return { counts, figures: { facilities: total(counts), population: area.population, areaKm2: area.areaKm2, censusYear: area.censusYear }, country };
    }
    // An area picked on the map: its numbers are known before its details have loaded.
    const known = areas?.find((p) => p.psgc_code === areaCode);
    return { counts: null, figures: known ? { facilities: known.facilities, population: known.population, areaKm2: known.area_km2, censusYear: known.census_year } : null, country };
  }, [regions, areaCode, area, areas, groupOf, picked]);

  const known = area ?? areas?.find((p) => p.psgc_code === areaCode);
  const title = !areaCode ? { name: 'Philippines', kind: null } : known ? placeName(known.name, known.level) : null;
  const parents = area
    ? [
        { code: area.regionPsgc, name: area.regionName, level: 'region' },
        { code: area.provincePsgc, name: area.provinceName, level: 'province' },
        { code: area.municipalityPsgc, name: area.municipalityName, level: 'municipality' },
      ].filter((p): p is { code: string; name: string; level: string } => Boolean(p.code && p.name && p.code !== area.psgcCode))
    : [];

  // ---------------------------------------------------------------- the camera
  // It follows the area, its bounds being known long before its sub-areas, unless a facility inside it is in view.
  const inFacility = useRef<string | null>(facilityId ? areaCode : null);
  useEffect(() => {
    if (!areaCode) setFocus(null);
    else if (area?.bbox && inFacility.current !== areaCode) setFocus(area.bbox);
  }, [areaCode, area]);

  const pickArea = (code: string | null) => {
    setUnknownArea(null);
    setPointed(null);
    inFacility.current = null;
    // What was nearest to a place before belongs to that place.
    if (tab === 'nearest') setTab('areas');
    setOrigin(null);
    if (code === areaCode) setFocus(area?.bbox ?? null);
    go({ area: code, facility: null });
    toMap();
    // The row that was pressed may be gone; the new heading tells where one is now.
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  };

  /** Phones: the panel comes up for a list that was asked for, and the list starts right under the tabs. */
  const showList = () => {
    if (isDesktop || !about.current) return;
    const listAtTop = window.scrollY + about.current.getBoundingClientRect().bottom - 58;
    window.scrollTo({ top: Math.min(listAtTop, Math.max(window.scrollY, window.innerHeight * 0.42)), behavior: 'smooth' });
  };

  // ---------------------------------------------------------------- one facility
  const [clicked, setClicked] = useState<(Place & { id: number }) | null>(null);
  const { data: detail } = useApi<{ data: FacilityDetail }>(facilityId ? `/public/facilities/${facilityId}` : null);
  const opened = facilityId && detail?.data.id === facilityId ? detail.data : null;
  const point = useMemo(
    () => (opened ? { lon: Number(opened.lon), lat: Number(opened.lat) } : facilityId && clicked?.id === facilityId ? clicked : null),
    [opened, facilityId, clicked],
  );
  const openFacility = (id: number, at: Place, options: { fly?: boolean; town?: string | null } = {}) => {
    setClicked({ ...at, id });
    if (options.town) inFacility.current = options.town;
    if (options.fly) setFlyTarget({ ...at, zoom: 15.5, key: id });
    go({ facility: String(id), ...(options.town ? { area: options.town } : {}) });
    toMap();
  };
  // A link to a facility (?facility=): the map flies there, and its town is what the panel shows behind it.
  const linked = useRef(facilityId);
  useEffect(() => {
    if (!opened || linked.current !== opened.id) return;
    linked.current = null;
    setFlyTarget({ lon: Number(opened.lon), lat: Number(opened.lat), zoom: 15.5, key: opened.id });
    if (areaCode || !opened.municipalityPsgc) return;
    inFacility.current = opened.municipalityPsgc;
    go({ area: opened.municipalityPsgc }, true);
  }, [opened, areaCode]);

  // ---------------------------------------------------------------- what is nearest to a place
  const [origin, setOrigin] = useState<Place | null>(null);
  const [nearCategory, setNearCategory] = useState('');
  const [locating, setLocating] = useState(false);
  const [noLocation, setNoLocation] = useState(false);
  const { data: found, isLoading: measuring, error: unmeasured } = useApi<{ data: NearestItem[] }>(
    origin ? `/public/nearest${qs({ lat: origin.lat.toFixed(6), lng: origin.lon.toFixed(6), category: nearCategory, limit: 8 })}` : null,
  );
  // After an error the places found before are still there, but belong to another starting point.
  const measured = Boolean(origin && !measuring && !unmeasured);
  const abroad = Boolean(measured && found?.data[0] && found.data[0].distanceM > ABROAD_M);
  const nearest = useMemo(() => (measured && !abroad ? found?.data ?? [] : []), [measured, abroad, found]);
  const nearMode = tab === 'nearest';
  useEffect(() => {
    if (origin && nearest.length) setFocus([[origin.lon, origin.lat], ...nearest.map((n): [number, number] => [n.lon, n.lat])]);
  }, [origin, nearest]);

  const startAt = (p: Place) => {
    setOrigin(p);
    setNoLocation(false);
    setTab('nearest');
    go({ facility: null });
  };
  const locateMe = () => {
    if (!navigator.geolocation) return setNoLocation(true);
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        startAt({ lon: coords.longitude, lat: coords.latitude });
        toMap();
      },
      () => {
        setLocating(false);
        setNoLocation(true);
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };
  const pickNearest = (i: number) => {
    const n = nearest[i];
    if (n) openFacility(n.id, { lon: n.lon, lat: n.lat });
  };
  const closeFacility = () => {
    go({ facility: null });
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  };
  useEffect(() => {
    if (!facilityId) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      // The search list closes first; a dialog (a photo) closes itself.
      if (e.key === 'Escape' && !document.querySelector('dialog[open], [role=combobox][aria-expanded=true]')) closeFacility();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [facilityId]);
  const activePin = nearMode ? nearest.findIndex((n) => n.id === facilityId) : -1;

  // ---------------------------------------------------------------- search
  const search = usePlaceSearch({
    id: 'explore-search',
    initial: params.get('q') ?? '',
    onPick: (hit: Hit) => {
      // Closes the phone keyboard, so the whole map is in view while it moves.
      searchInput.current?.blur();
      if (hit.kind === 'area') pickArea(hit.area.psgcCode);
      else openFacility(hit.facility.id, { lon: Number(hit.facility.lon), lat: Number(hit.facility.lat) }, { fly: true, town: hit.facility.municipalityPsgc });
    },
  });

  // Over the map: the panel on the left (desktop); the search field, the legend button and the edge of the panel (phones).
  const padding = useMemo(() => {
    if (isDesktop) return { left: 416 };
    const peek = typeof window === 'undefined' ? PEEK : Math.min(PEEK, Math.round(window.innerHeight * 0.4));
    return { top: 64, right: 20, bottom: peek + 40 };
  }, [isDesktop]);
  const overList = useScrolledPast(320);

  return (
    <>
      <ExploreFrame
        searchOnTop={search.showList}
        search={
          <>
            <input ref={searchInput} {...search.field} placeholder={SEARCH_PLACEHOLDER} aria-label={SEARCH_PLACEHOLDER} className={searchFieldClass} />
            {search.text ? (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  search.setText('');
                  searchInput.current?.focus();
                }}
                className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-lg text-stone-400 hover:text-stone-700"
                aria-label="Clear search"
              >
                <X className="size-4" />
              </button>
            ) : null}
            <SearchResults search={search} className="inset-x-0 mt-1.5" />
          </>
        }
        map={
          <>
            <AreaFacilityMap
              scope="public"
              metric={metric}
              metricLabel={metricLabel}
              boundaries={boundaries}
              selectedArea={areaCode}
              pointedArea={pointed}
              onAreaClick={pickArea}
              highlight={highlight}
              showOthers={!picked.length}
              groups={groups}
              categories={pickedCategories}
              within={nearMode && origin ? null : boundaryQuery?.parent}
              onFacility={(id, p) => openFacility(id, p)}
              picking={nearMode}
              onPick={startAt}
              nearest={nearMode && origin ? { origin, places: nearest, active: activePin >= 0 ? activePin : null, onSelect: pickNearest } : null}
              onLocate={startAt}
              selectedPoint={activePin >= 0 ? null : point}
              flyTarget={flyTarget}
              focus={focus}
              padding={padding}
              center={view.center}
              zoom={view.zoom}
              prefer3D
              fullscreen={false}
            />
            {nearMode && !origin ? (
              <p className="pointer-events-none absolute inset-x-4 top-[140px] mx-auto w-fit rounded-full bg-brand-950 px-4 py-2 text-center text-sm font-semibold text-white shadow-lift ring-1 ring-white/15 animate-fade-in lg:hidden">
                Tap the map to choose a place
              </p>
            ) : null}
          </>
        }
      >
        {facilityId ? (
          <div className="thin-scroll-light min-h-[var(--peek)] lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
            <FacilityCard key={facilityId} id={facilityId} scope="public" bare onClose={closeFacility} />
          </div>
        ) : (
          <>
            <div ref={about} className="px-5 pt-2 lg:pt-3">
              {areaCode ? (
                <nav aria-label="Larger areas" className="-ml-1 flex flex-wrap items-center text-[13px] text-stone-500">
                  {[{ code: null, name: 'Philippines', level: '' }, ...parents].map((p, i) => (
                    <span key={p.code ?? 'ph'} className="inline-flex items-center">
                      {i ? <ChevronRight className="size-3.5 text-stone-400" aria-hidden /> : null}
                      <button type="button" onClick={() => pickArea(p.code)} className="rounded px-1 py-0.5 font-medium hover:text-ink hover:underline pointer-coarse:py-1.5">
                        {placeName(p.name, p.level).name}
                      </button>
                    </span>
                  ))}
                </nav>
              ) : null}
              <div className="flex items-baseline justify-between gap-3">
                <h1 ref={heading} tabIndex={-1} className="min-w-0 text-balance text-2xl font-semibold leading-tight text-ink outline-none">
                  {title ? title.name : problem ? 'This place' : <span className="inline-block h-6 w-44 animate-pulse rounded-md bg-sand-200 align-middle" />}
                </h1>
                {title?.kind ? <span className="shrink-0 text-[13px] text-stone-500">{title.kind}</span> : null}
              </div>
              {figures ? (
                <Headline metric={metric} place={figures} country={country} isCountry={!areaCode} facilities={facilitiesName} />
              ) : problem ? null : (
                <div aria-hidden className="mt-3 h-14 animate-pulse rounded-md bg-sand-100" />
              )}
              {problem ? <LoadProblem error={problem} className="mt-3" /> : null}
              {unknownArea ? (
                <p role="status" className="mt-3 rounded-lg bg-sand-100 px-3 py-2 text-[13px] leading-relaxed text-stone-700">
                  The link asked for an area with the code {unknownArea}, which is not in the map data. This is the whole country.
                </p>
              ) : null}
            </div>
            <Tabs
              id="explore"
              label="Explore by"
              value={tab}
              options={TABS}
              onChange={(next) => {
                setTab(next);
                if (next === 'nearest' && !origin) toMap();
                else showList();
              }}
              className="sticky top-16 z-10 mt-1.5 bg-surface px-5 lg:static lg:mt-3"
            />
            <div id="explore-panel" role="tabpanel" aria-labelledby={`explore-${tab}-tab`} className="thin-scroll-light max-lg:pb-16 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:rounded-b-2xl">
              {tab === 'areas' ? (
                <AreaRanking
                  key={boundaryQuery ? `${boundaryQuery.level} ${boundaryQuery.parent ?? ''}` : 'loading'}
                  areas={areas}
                  failed={Boolean(problem)}
                  shading={shading}
                  metric={metric}
                  onMetric={(m) => go({ by: m === 'per10k' ? null : m }, true)}
                  metricLabel={metricLabel}
                  selected={areaCode}
                  onPoint={setPointed}
                  onPick={pickArea}
                />
              ) : tab === 'services' ? (
                <ServicePicker groups={typeGroups} counts={counts} highlight={highlight} onHighlight={(next) => go({ highlight: next.some(Boolean) ? next.map((g) => g ?? '').join(',').replace(/,+$/, '') : null }, true)} />
              ) : (
                <NearestList
                  items={nearest}
                  started={Boolean(origin)}
                  loading={Boolean(origin && measuring)}
                  error={origin ? unmeasured : undefined}
                  note={
                    noLocation
                      ? 'Your browser did not share the location. Choose a place on the map instead.'
                      : abroad
                        ? 'That place is outside the Philippines. Choose one on the map instead.'
                        : null
                  }
                  categories={categories}
                  groups={groups}
                  category={nearCategory}
                  onCategory={setNearCategory}
                  onLocate={locateMe}
                  locating={locating}
                  onPick={pickNearest}
                  onClear={() => {
                    setOrigin(null);
                    setFocus(area?.bbox ?? null);
                  }}
                />
              )}
            </div>
          </>
        )}
      </ExploreFrame>

      {/* Phones: the panel covers the map by now. */}
      {overList ? (
        <button
          type="button"
          onClick={toMap}
          className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-1/2 z-20 inline-flex min-h-11 -translate-x-1/2 items-center gap-2 rounded-full bg-brand-950 px-5 text-sm font-semibold text-white shadow-lift ring-1 ring-white/15 animate-fade-in lg:hidden"
        >
          <MapIcon className="size-4" aria-hidden />
          Map
        </button>
      ) : null}
    </>
  );
}
