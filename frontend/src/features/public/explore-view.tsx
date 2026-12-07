'use client';

import clsx from 'clsx';
import { Building2, ChevronRight, Crosshair, Layers, LocateFixed, MapPin, Navigation, Search, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { CategorySelect } from '@/components/category-select';
import { GroupHighlighter } from '@/components/map/group-highlighter';
import { Button } from '@/components/ui/button';
import { Alert, LoadingBlock } from '@/components/ui/feedback';
import { Segmented } from '@/components/ui/segmented';
import { qs, useApi } from '@/lib/api';
import { PH_VIEW } from '@/lib/config';
import { formatDistance, formatNumber, LEVEL_LABEL } from '@/lib/format';
import { settingValue, useCategories, useDebounced, useMediaQuery, usePublicConfig } from '@/lib/hooks';
import type { AreaDetail, AreaOption, BoundaryProps, FacilityDetail, FeatureCollection, Group, Level } from '@/lib/types';
import { FacilityCard } from './facility-card';

const AreaFacilityMap = dynamic(() => import('@/components/map/area-facility-map'), {
  ssr: false,
  loading: () => <LoadingBlock label="Loading map…" className="h-full bg-sand-100" />,
});

const NEXT_LEVEL: Record<Level, Level | null> = { region: 'province', province: 'municipality', municipality: 'barangay', barangay: null };

interface NearestItem {
  id: number;
  name: string | null;
  categoryName: string;
  distanceM: number;
  bearingDeg: number;
  lat: number;
  lon: number;
  barangayName: string | null;
  municipalityName: string | null;
}

type Point = { lon: number; lat: number };
type Hit = { kind: 'area'; key: string; area: AreaOption } | { kind: 'facility'; key: string; facility: NearestItem };

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const compass = (deg: number) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

/** Phones: the selected facility in a strip over the map (the full card is further down the page). */
function FacilityPeek({ id, onDetails, onClose }: { id: number; onDetails: () => void; onClose: () => void }) {
  const { data } = useApi<{ data: FacilityDetail }>(`/public/facilities/${id}`);
  const f = data?.data;
  return (
    <div className="absolute inset-x-3 bottom-3 z-10 flex items-center gap-2 rounded-2xl bg-white p-2 pl-4 shadow-lift ring-1 ring-stone-200/80 animate-fade-in lg:hidden">
      <div className="min-w-0 flex-1 py-1">
        <p className="truncate text-[13px] font-medium text-coral-600">{f?.categoryName ?? 'Facility'}</p>
        <p className="truncate text-[15px] font-semibold text-ink">{f ? f.name ?? 'Unnamed facility' : 'Loading…'}</p>
      </div>
      <Button size="sm" variant="secondary" onClick={onDetails}>
        Details
      </Button>
      <button type="button" onClick={onClose} aria-label="Close" className="grid size-10 shrink-0 place-items-center rounded-xl text-stone-500 hover:bg-sand-100">
        <X className="size-4" />
      </button>
    </div>
  );
}

export function ExploreView() {
  const params = useSearchParams();
  const { data: cfg } = usePublicConfig();
  const config = cfg?.data;
  const view = settingValue(config, 'map.default_view', PH_VIEW);
  const { categories, groups } = useCategories(true);
  const isDesktop = useMediaQuery('(min-width: 1024px)');

  // Deep links from the home page: ?area=, ?facility=, ?q=, ?highlight=
  const initialFacility = Number(params.get('facility')) || null;
  const [tab, setTab] = useState<'layers' | 'nearby'>('layers');
  // The facility types picked in the Layers tab (a slot keeps its color). None picked: every facility is shown.
  const [highlight, setHighlight] = useState<(string | null)[]>(() => [params.get('highlight') || null, null, null]);
  const [areaCode, setAreaCode] = useState<string | null>(() => params.get('area'));
  const [facilityId, setFacilityId] = useState<number | null>(initialFacility);
  const [selectedPoint, setSelectedPoint] = useState<Point | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [picking, setPicking] = useState(false);
  const [origin, setOrigin] = useState<Point | null>(null);
  const [nearCategory, setNearCategory] = useState('');
  const [geoError, setGeoError] = useState<string | null>(null);
  const [flyTarget, setFlyTarget] = useState<{ lon: number; lat: number; zoom?: number; key?: number } | null>(null);
  const [search, setSearch] = useState(() => params.get('q') ?? '');
  const [searchOpen, setSearchOpen] = useState(() => Boolean(params.get('q')));
  const [active, setActive] = useState(-1);
  const q = useDebounced(search.trim(), 300);
  const inputRef = useRef<HTMLInputElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  // Only the picked types are on the map, in the shading and in the area's counts (undefined = all facilities).
  const typeGroups = useMemo(() => groups.filter((g) => categories.some((c) => c.groupCode === g.code)), [groups, categories]);
  const picked = useMemo(
    () => highlight.map((code) => typeGroups.find((g) => g.code === code)).filter((g): g is Group => Boolean(g)),
    [highlight, typeGroups],
  );
  const pickedCategories = useMemo(() => {
    if (!picked.length) return undefined;
    const codes = new Set(picked.map((g) => g.code));
    return categories.filter((c) => codes.has(c.groupCode)).map((c) => c.code);
  }, [picked, categories]);
  const pickedNames = new Intl.ListFormat('en', { type: 'conjunction' }).format(picked.map((g) => g.name));
  const shadingLabel =
    picked.length === 1 ? `${picked[0]!.name} facilities per 10,000 people` : picked.length ? 'Selected facilities per 10,000 people' : undefined;

  const { data: deepFacility } = useApi<{ data: { lat: number; lon: number } }>(initialFacility ? `/public/facilities/${initialFacility}` : null);
  useEffect(() => {
    if (!deepFacility?.data || !initialFacility) return;
    const p = { lon: deepFacility.data.lon, lat: deepFacility.data.lat };
    setSelectedPoint(p);
    setFlyTarget({ ...p, zoom: 15, key: initialFacility });
  }, [deepFacility, initialFacility]);

  // The loaded area can still be the previous one while the next loads: the panel and the camera use only a match.
  const { data: areaData } = useApi<{ data: AreaDetail }>(areaCode ? `/public/boundaries/${areaCode}` : null);
  const loadedArea = areaCode ? areaData?.data ?? null : null;
  const area = loadedArea && loadedArea.psgcCode === areaCode ? loadedArea : null;
  // Camera focus: the area's bounds once known; kept while the next area loads (no detour to the whole country).
  const [focus, setFocus] = useState<[number, number, number, number] | null>(null);
  useEffect(() => {
    if (!areaCode) setFocus(null);
    else if (area?.bbox) setFocus(area.bbox);
  }, [areaCode, area]);

  // Which polygons to show: children of the selected area (siblings for a barangay). The previous area's stay on
  // screen until the next area is known.
  const boundaryQuery = useMemo(() => {
    if (!areaCode) return { level: 'region' as Level, parent: undefined };
    if (!loadedArea) return null;
    const next = NEXT_LEVEL[loadedArea.level];
    if (next) return { level: next, parent: loadedArea.psgcCode };
    return { level: 'barangay' as Level, parent: loadedArea.municipalityPsgc ?? loadedArea.parentPsgc ?? undefined };
  }, [areaCode, loadedArea]);
  const { data: boundaries } = useApi<FeatureCollection<BoundaryProps>>(
    boundaryQuery
      ? `/public/boundaries/geojson${qs({ level: boundaryQuery.level, parent: boundaryQuery.parent, categories: pickedCategories })}`
      : null,
  );

  const { data: nearest, isLoading: nearestLoading } = useApi<{ data: NearestItem[] }>(
    origin ? `/public/nearest${qs({ lat: origin.lat.toFixed(6), lng: origin.lon.toFixed(6), category: nearCategory, limit: 8 })}` : null,
  );

  // Search: places first, then facilities, as one list (arrow keys and Enter move through both).
  const searchable = q.length >= 2;
  const { data: areaHits, isValidating: areasLoading } = useApi<{ data: AreaOption[] }>(
    searchable ? `/public/boundaries/search?q=${encodeURIComponent(q)}` : null,
  );
  const { data: facilityHits, isValidating: facilitiesLoading } = useApi<{ data: NearestItem[] }>(
    searchable ? `/public/facilities/search?q=${encodeURIComponent(q)}` : null,
  );
  const hits = useMemo<Hit[]>(
    () =>
      searchable
        ? [
            ...(areaHits?.data ?? []).map((a) => ({ kind: 'area' as const, key: `a-${a.psgcCode}`, area: a })),
            ...(facilityHits?.data ?? []).map((f) => ({ kind: 'facility' as const, key: `f-${f.id}`, facility: f })),
          ]
        : [],
    [searchable, areaHits, facilityHits],
  );
  const searching = searchable && (areasLoading || facilitiesLoading);
  const upToDate = q === search.trim();
  useEffect(() => setActive(-1), [q]);

  const selectFacility = (id: number, point: Point, fly: boolean) => {
    setFacilityId(id);
    setSelectedPoint(point);
    if (fly) setFlyTarget({ ...point, zoom: 15, key: id });
  };
  const clearFacility = () => {
    setFacilityId(null);
    setSelectedPoint(null);
  };

  const pick = (hit: Hit) => {
    if (hit.kind === 'area') setAreaCode(hit.area.psgcCode);
    else selectFacility(hit.facility.id, { lon: hit.facility.lon, lat: hit.facility.lat }, true);
    setSearch('');
    setSearchOpen(false);
    setActive(-1);
    // Closes the phone keyboard, so the whole map is in view while it moves.
    inputRef.current?.blur();
  };

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && hits.length) {
      e.preventDefault();
      setSearchOpen(true);
      setActive((i) => (i + 1) % hits.length);
    } else if (e.key === 'ArrowUp' && hits.length) {
      e.preventDefault();
      setActive((i) => (i <= 0 ? hits.length - 1 : i - 1));
    } else if (e.key === 'Enter') {
      // The phone's Search key: the highlighted result, else the first one (once the list matches what was typed).
      e.preventDefault();
      const hit = hits[active >= 0 ? active : 0];
      if (hit && upToDate) pick(hit);
    } else if (e.key === 'Escape') {
      setSearchOpen(false);
      setActive(-1);
    }
  };

  const locateMe = () => {
    setGeoError(null);
    if (!navigator.geolocation) {
      setGeoError('Your browser does not support location access.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p = { lon: pos.coords.longitude, lat: pos.coords.latitude };
        setOrigin(p);
        setFlyTarget({ ...p, zoom: 14, key: Date.now() });
      },
      () => setGeoError('Location access was denied. Pick a point on the map instead.'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const breadcrumb = area
    ? [
        area.regionPsgc && area.regionPsgc !== area.psgcCode ? { code: area.regionPsgc, name: area.regionName } : null,
        area.provincePsgc && area.provincePsgc !== area.psgcCode ? { code: area.provincePsgc, name: area.provinceName } : null,
        area.municipalityPsgc && area.municipalityPsgc !== area.psgcCode ? { code: area.municipalityPsgc, name: area.municipalityName } : null,
      ].filter((x): x is { code: string; name: string | null } => Boolean(x))
    : [];
  const counted = pickedCategories ? new Set(pickedCategories) : null;
  const facilitiesInArea = area ? area.facilityCounts.reduce((s, c) => (!counted || counted.has(c.categoryCode) ? s + c.count : s), 0) : null;
  const per10k = area?.population && facilitiesInArea !== null ? (facilitiesInArea / area.population) * 10000 : null;

  // Panels over the map: the floating panel on the left (desktop), the search bar on top (phones).
  const padding = useMemo(() => (isDesktop ? { left: 416 } : { top: 64 }), [isDesktop]);
  const showList = searchOpen && searchable;
  const activeId = active >= 0 && hits[active] ? `explore-hit-${hits[active]!.key}` : undefined;

  return (
    <div className="relative lg:h-dvh lg:overflow-hidden">
      {/* map: below the fixed header; full-bleed on desktop */}
      {/* Never taller than the screen (a phone held sideways is only ~340px tall). */}
      <div className="relative h-[62dvh] min-h-[min(400px,calc(100dvh-1rem))] pt-16 lg:absolute lg:inset-0 lg:h-auto">
        <AreaFacilityMap
          scope="public"
          metric="per10k"
          metricLabel={shadingLabel}
          boundaries={boundaries}
          selectedArea={areaCode}
          onAreaClick={setAreaCode}
          highlight={highlight}
          showOthers={!picked.length}
          groups={groups}
          categories={pickedCategories}
          vectorTiles={config?.capabilities.vectorTiles ?? false}
          clusterBelowZoom={config?.capabilities.clusterBelowZoom ?? 11}
          dataVersion={config?.dataVersion ?? 0}
          onFacility={(id, p) => selectFacility(id, p, false)}
          onTruncated={setTruncated}
          picking={picking}
          onPick={(p) => {
            setOrigin(p);
            setPicking(false);
            setTab('nearby');
          }}
          origin={origin}
          onLocate={(p) => {
            setOrigin(p);
            setTab('nearby');
          }}
          selectedPoint={selectedPoint}
          flyTarget={flyTarget}
          focus={focus}
          padding={padding}
          center={view.center}
          zoom={view.zoom}
          legendPosition="bottom-right"
          legendHiddenOnPhone={Boolean(facilityId)}
        />
        {facilityId && !isDesktop ? (
          <FacilityPeek id={facilityId} onClose={clearFacility} onDetails={() => cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />
        ) : null}
      </div>

      {/* search: on the map on phones (results stay above the keyboard), at the top of the panel on desktop */}
      <div className="absolute left-3 right-[60px] top-[76px] z-30 lg:left-4 lg:right-auto lg:top-20 lg:w-[384px] lg:p-4 lg:pb-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-stone-400" aria-hidden />
          <input
            ref={inputRef}
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            role="combobox"
            aria-expanded={showList}
            aria-controls="explore-search-results"
            aria-autocomplete="list"
            aria-activedescendant={activeId}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setSearchOpen(true);
            }}
            onFocus={() => setSearchOpen(true)}
            onBlur={() => setSearchOpen(false)}
            onKeyDown={onSearchKey}
            placeholder="Search a place or facility"
            aria-label="Search a place or facility"
            className="h-12 w-full rounded-xl border border-stone-200 bg-white pl-10 pr-11 text-ink shadow-lift transition placeholder:text-stone-400 focus:border-brand-400 focus:outline-none focus:ring-4 focus:ring-brand-100 lg:h-11 lg:border-sand-200 lg:bg-sand-50 lg:text-sm lg:shadow-none lg:focus:bg-white [&::-webkit-search-cancel-button]:hidden"
          />
          {search ? (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setSearch('');
                inputRef.current?.focus();
              }}
              className="absolute right-1 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-lg text-stone-400 hover:bg-sand-100 hover:text-stone-700"
              aria-label="Clear search"
            >
              <X className="size-4" />
            </button>
          ) : null}
        </div>
        {showList ? (
          <div
            id="explore-search-results"
            role="listbox"
            aria-label="Search results"
            className="thin-scroll-light absolute inset-x-0 top-full mt-1.5 max-h-[min(20rem,48dvh)] overflow-y-auto rounded-2xl border border-stone-200 bg-white p-1.5 shadow-lift animate-fade-in lg:inset-x-4 lg:-mt-1"
          >
            {hits.map((hit, i) => (
              <button
                key={hit.key}
                id={`explore-hit-${hit.key}`}
                type="button"
                role="option"
                aria-selected={i === active}
                tabIndex={-1}
                // Keeps the focus in the field, so the list does not close before the click lands.
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(hit)}
                className={clsx('flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left', i === active ? 'bg-brand-50' : 'hover:bg-sand-50')}
              >
                {hit.kind === 'area' ? (
                  <MapPin className="size-4 shrink-0 text-brand-600" aria-hidden />
                ) : (
                  <Building2 className="size-4 shrink-0 text-coral-500" aria-hidden />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-ink">{hit.kind === 'area' ? hit.area.name : hit.facility.name ?? 'Unnamed facility'}</span>
                  <span className="block truncate text-xs text-stone-500">
                    {hit.kind === 'area'
                      ? `${LEVEL_LABEL[hit.area.level]}${hit.area.parentName ? ` · ${hit.area.parentName}` : ''}`
                      : `${hit.facility.categoryName}${hit.facility.municipalityName ? ` · ${hit.facility.municipalityName}` : ''}`}
                  </span>
                </span>
              </button>
            ))}
            {!hits.length ? (
              <p className="px-3 py-3 text-sm text-stone-500" role="status">
                {searching || !upToDate ? 'Searching…' : `No place or facility matches “${q}”.`}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      {picking ? (
        <div className="pointer-events-none absolute left-1/2 top-[140px] z-20 -translate-x-1/2 animate-fade-in lg:top-24">
          <p className="max-w-[calc(100vw-2rem)] rounded-full bg-ink px-4 py-2 text-center text-sm font-semibold text-white shadow-lift">
            <span className="pointer-coarse:hidden">Click</span>
            <span className="hidden pointer-coarse:inline">Tap</span> the map to set your starting point
          </p>
        </div>
      ) : null}

      {/* floating panel */}
      <aside className="relative z-10 flex flex-col border-t border-stone-200 bg-white pt-4 lg:absolute lg:bottom-4 lg:left-4 lg:top-20 lg:w-[384px] lg:rounded-2xl lg:border-0 lg:pt-[72px] lg:shadow-lift lg:ring-1 lg:ring-stone-200/70">
        {/* area summary */}
        <div className="px-4">
          <div className="rounded-xl bg-brand-950 p-4 text-white">
            {areaCode ? (
              <nav aria-label="Area" className="mb-1 flex flex-wrap items-center gap-1 text-xs text-white/60">
                <button type="button" className="-my-1.5 py-1.5 hover:text-white" onClick={() => setAreaCode(null)}>
                  Philippines
                </button>
                {breadcrumb.map((b) => (
                  <span key={b.code} className="inline-flex items-center gap-1">
                    <ChevronRight className="size-3 text-white/35" aria-hidden />
                    <button type="button" className="-my-1.5 py-1.5 hover:text-white" onClick={() => setAreaCode(b.code)}>
                      {b.name}
                    </button>
                  </span>
                ))}
              </nav>
            ) : (
              <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-sun-300">Exploring</p>
            )}
            <div className="flex items-baseline justify-between gap-2">
              <h1 className="truncate text-xl font-semibold">{area ? area.name : areaCode ? 'Loading…' : 'Philippines'}</h1>
              {area ? <span className="shrink-0 text-xs text-sun-300">{LEVEL_LABEL[area.level]}</span> : null}
            </div>
            {area ? (
              <dl className="mt-3 grid grid-cols-3 gap-2">
                {[
                  { label: 'People', value: formatNumber(area.population) },
                  { label: 'Facilities', value: formatNumber(facilitiesInArea) },
                  { label: 'Per 10k', value: per10k === null ? '—' : formatNumber(per10k, per10k > 0 && per10k < 1 ? 2 : 1) },
                ].map((s) => (
                  <div key={s.label} className="rounded-xl bg-white/10 px-2 py-1.5 text-center">
                    <dt className="text-[10px] font-medium uppercase tracking-wider text-white/55">{s.label}</dt>
                    <dd className="tabular text-sm font-semibold">{s.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {area && picked.length ? <p className="mt-2 text-xs text-white/60">Counting {pickedNames} facilities only.</p> : null}
            {!area && !areaCode ? (
              <p className="mt-1 text-xs text-white/60">
                <span className="pointer-coarse:hidden">Click</span>
                <span className="hidden pointer-coarse:inline">Tap</span> a region on the map, or search above. The 3D button raises each area by its
                facilities per person.
              </p>
            ) : null}
          </div>
        </div>

        <div className="px-4 pt-3">
          <Segmented
            ariaLabel="Panel"
            value={tab}
            onChange={setTab}
            fill
            options={[
              { value: 'layers', label: 'Layers', icon: <Layers className="size-3.5" /> },
              { value: 'nearby', label: 'Nearest', icon: <Navigation className="size-3.5" /> },
            ]}
          />
        </div>

        <div className="thin-scroll-light flex-1 space-y-3 overflow-y-auto p-4 lg:rounded-b-3xl">
          {facilityId ? (
            <div ref={cardRef} className="scroll-mt-20">
              <FacilityCard id={facilityId} scope="public" onClose={clearFacility} />
            </div>
          ) : null}

          {tab === 'layers' ? (
            <>
              <GroupHighlighter mode="filter" groups={typeGroups} highlight={highlight} onHighlight={setHighlight} />
              {truncated ? <Alert tone="info">Showing the first 10,000 facilities in view. Zoom in to see all.</Alert> : null}
            </>
          ) : (
            <div className="space-y-3">
              <CategorySelect categories={categories} groups={groups} value={nearCategory} onChange={setNearCategory} placeholder="Any type of facility" allowEmpty />
              <div className="grid grid-cols-2 gap-2">
                <Button variant="primary" onClick={locateMe} icon={<LocateFixed className="size-4" />}>
                  My location
                </Button>
                <Button variant={picking ? 'accent' : 'secondary'} onClick={() => setPicking((p) => !p)} icon={<Crosshair className="size-4" />}>
                  {picking ? 'Cancel' : 'Pick on map'}
                </Button>
              </div>
              {geoError ? <Alert tone="warning">{geoError}</Alert> : null}
              {!origin ? (
                <div className="rounded-2xl border border-dashed border-sand-300 px-4 py-5 text-center">
                  <p className="text-sm font-semibold text-ink">Choose a starting point</p>
                  <p className="mt-0.5 text-[13px] text-stone-500">Use your location or a point on the map: the closest facilities are listed here, by straight-line distance.</p>
                </div>
              ) : null}
              {nearestLoading ? <LoadingBlock className="min-h-16" /> : null}
              <ol className="space-y-1.5">
                {nearest?.data.map((n, i) => (
                  <li key={n.id}>
                    <button
                      type="button"
                      className={clsx(
                        'flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition',
                        facilityId === n.id ? 'border-brand-300 bg-brand-50' : 'border-stone-200/80 bg-white hover:border-brand-200 hover:bg-brand-50/40',
                      )}
                      onClick={() => selectFacility(n.id, { lon: n.lon, lat: n.lat }, true)}
                    >
                      <span className="tabular flex size-7 shrink-0 items-center justify-center rounded-lg bg-sand-100 text-xs font-bold text-stone-600">{i + 1}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-ink">{n.name ?? 'Unnamed facility'}</span>
                        <span className="block truncate text-xs text-stone-500">
                          {n.categoryName} · {compass(n.bearingDeg)}
                          {n.barangayName ? ` · Brgy. ${n.barangayName}` : ''}
                        </span>
                      </span>
                      <span className="tabular shrink-0 text-sm font-bold text-brand-700">{formatDistance(n.distanceM)}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
