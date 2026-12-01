'use client';

import clsx from 'clsx';
import { Building2, ChevronRight, Crosshair, Layers, LocateFixed, MapPin, Navigation, Search, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { CategorySelect } from '@/components/category-select';
import { GroupHighlighter } from '@/components/map/group-highlighter';
import { DEFAULT_HIGHLIGHT } from '@/components/map/groups';
import { Button } from '@/components/ui/button';
import { Alert, LoadingBlock } from '@/components/ui/feedback';
import { Segmented } from '@/components/ui/segmented';
import { qs, useApi } from '@/lib/api';
import { PH_VIEW } from '@/lib/config';
import { formatDistance, formatNumber, LEVEL_LABEL } from '@/lib/format';
import { settingValue, useCategories, useDebounced, usePublicConfig } from '@/lib/hooks';
import type { AreaDetail, AreaOption, BoundaryProps, FeatureCollection, Level } from '@/lib/types';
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

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const compass = (deg: number) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

export function ExploreView() {
  const params = useSearchParams();
  const { data: cfg } = usePublicConfig();
  const config = cfg?.data;
  const view = settingValue(config, 'map.default_view', PH_VIEW);
  const { categories, groups } = useCategories(true);

  // Deep links from the home page: ?area=, ?facility=, ?q=, ?highlight=
  const initialFacility = Number(params.get('facility')) || null;
  const [tab, setTab] = useState<'layers' | 'nearby'>('layers');
  const [highlight, setHighlight] = useState<(string | null)[]>(() => {
    const h = params.get('highlight');
    return h ? [h, null, null] : DEFAULT_HIGHLIGHT;
  });
  const [showOthers, setShowOthers] = useState(true);
  const [areaCode, setAreaCode] = useState<string | null>(() => params.get('area'));
  const [facilityId, setFacilityId] = useState<number | null>(initialFacility);
  const [truncated, setTruncated] = useState(false);
  const [picking, setPicking] = useState(false);
  const [origin, setOrigin] = useState<{ lon: number; lat: number } | null>(null);
  const [nearCategory, setNearCategory] = useState('');
  const [geoError, setGeoError] = useState<string | null>(null);
  const [flyTarget, setFlyTarget] = useState<{ lon: number; lat: number; zoom?: number; key?: number } | null>(null);
  const [search, setSearch] = useState(() => params.get('q') ?? '');
  const [searchOpen, setSearchOpen] = useState(() => Boolean(params.get('q')));
  const q = useDebounced(search.trim(), 300);

  const { data: deepFacility } = useApi<{ data: { lat: number; lon: number } }>(initialFacility ? `/public/facilities/${initialFacility}` : null);
  useEffect(() => {
    if (deepFacility?.data && initialFacility) setFlyTarget({ lon: deepFacility.data.lon, lat: deepFacility.data.lat, zoom: 15, key: initialFacility });
  }, [deepFacility, initialFacility]);

  const { data: areaData } = useApi<{ data: AreaDetail }>(areaCode ? `/public/boundaries/${areaCode}` : null);
  const area = areaCode ? areaData?.data ?? null : null;

  // Which polygons to show: children of the selected area (siblings for a barangay).
  const boundaryQuery = useMemo(() => {
    if (!areaCode) return { level: 'region' as Level, parent: undefined };
    if (!area) return null;
    const next = NEXT_LEVEL[area.level];
    if (next) return { level: next, parent: area.psgcCode };
    return { level: 'barangay' as Level, parent: area.municipalityPsgc ?? area.parentPsgc ?? undefined };
  }, [areaCode, area]);
  const { data: boundaries } = useApi<FeatureCollection<BoundaryProps>>(
    boundaryQuery ? `/public/boundaries/geojson${qs({ level: boundaryQuery.level, parent: boundaryQuery.parent })}` : null,
  );

  const { data: nearest, isLoading: nearestLoading } = useApi<{ data: NearestItem[] }>(
    origin ? `/public/nearest${qs({ lat: origin.lat.toFixed(6), lng: origin.lon.toFixed(6), category: nearCategory, limit: 8 })}` : null,
  );
  const { data: areaHits } = useApi<{ data: AreaOption[] }>(q.length >= 2 ? `/public/boundaries/search?q=${encodeURIComponent(q)}` : null);
  const { data: facilityHits } = useApi<{ data: (NearestItem & { categoryName: string })[] }>(
    q.length >= 2 ? `/public/facilities/search?q=${encodeURIComponent(q)}` : null,
  );
  const hasHits = Boolean(areaHits?.data.length || facilityHits?.data.length);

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
  const facilitiesInArea = area?.facilityCounts.reduce((s, c) => s + c.count, 0) ?? null;
  const per10k = area?.population && facilitiesInArea !== null ? (facilitiesInArea / area.population) * 10000 : null;

  return (
    <div className="relative lg:h-dvh lg:overflow-hidden">
      {/* map: below the fixed header; full-bleed on desktop */}
      {/* Never taller than the screen (a phone held sideways is only ~340px tall). */}
      <div className="h-[60dvh] min-h-[min(380px,calc(100dvh-1rem))] pt-16 lg:absolute lg:inset-0 lg:h-auto">
        <AreaFacilityMap
          scope="public"
          metric="per10k"
          boundaries={boundaries}
          selectedArea={areaCode}
          onAreaClick={setAreaCode}
          highlight={highlight}
          showOthers={showOthers}
          groups={groups}
          vectorTiles={config?.capabilities.vectorTiles ?? false}
          clusterBelowZoom={config?.capabilities.clusterBelowZoom ?? 11}
          dataVersion={config?.dataVersion ?? 0}
          onFacility={setFacilityId}
          onTruncated={setTruncated}
          picking={picking}
          onPick={(p) => {
            setOrigin(p);
            setPicking(false);
            setTab('nearby');
          }}
          origin={origin}
          flyTarget={flyTarget}
          fitAreas={!(initialFacility && !areaCode)}
          center={view.center}
          zoom={view.zoom}
          legendPosition="bottom-right"
        />
      </div>

      {picking ? (
        <div className="pointer-events-none absolute left-1/2 top-24 z-20 -translate-x-1/2 animate-fade-in">
          <p className="max-w-[calc(100vw-2rem)] rounded-full bg-ink px-4 py-2 text-center text-sm font-semibold text-white shadow-lift">
            <span className="pointer-coarse:hidden">Click</span>
            <span className="hidden pointer-coarse:inline">Tap</span> the map to set your starting point
          </p>
        </div>
      ) : null}

      {/* floating panel */}
      <aside className="relative z-10 flex flex-col border-t border-stone-200 bg-white lg:absolute lg:bottom-4 lg:left-4 lg:top-20 lg:w-[384px] lg:rounded-2xl lg:border-0 lg:shadow-lift lg:ring-1 lg:ring-stone-200/70">
        {/* search */}
        <div className="relative z-20 p-4 pb-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-stone-400" aria-hidden />
            <input
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              spellCheck={false}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setSearchOpen(true);
              }}
              onFocus={() => setSearchOpen(true)}
              placeholder="Search a place or facility"
              aria-label="Search a place or facility"
              className="h-11 w-full rounded-xl border border-sand-200 bg-sand-50 pl-10 pr-11 text-sm text-ink transition placeholder:text-stone-400 focus:border-brand-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand-100 [&::-webkit-search-cancel-button]:hidden"
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-1 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-stone-400 hover:bg-sand-100 hover:text-stone-700"
                aria-label="Clear search"
              >
                <X className="size-4" />
              </button>
            ) : null}
          </div>
          {searchOpen && q.length >= 2 && hasHits ? (
            <div className="thin-scroll-light absolute inset-x-4 top-full z-30 -mt-1 max-h-80 overflow-y-auto rounded-2xl border border-stone-200 bg-white p-1.5 shadow-lift animate-fade-in">
              {areaHits?.data.map((a) => (
                <button
                  key={a.psgcCode}
                  type="button"
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-sand-50"
                  onClick={() => {
                    setAreaCode(a.psgcCode);
                    setSearch('');
                    setSearchOpen(false);
                  }}
                >
                  <MapPin className="size-4 shrink-0 text-brand-500" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">{a.name}</span>
                    <span className="block truncate text-xs text-stone-500">
                      {LEVEL_LABEL[a.level]}
                      {a.parentName ? ` · ${a.parentName}` : ''}
                    </span>
                  </span>
                </button>
              ))}
              {facilityHits?.data.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-sand-50"
                  onClick={() => {
                    setFacilityId(f.id);
                    setFlyTarget({ lon: f.lon, lat: f.lat, zoom: 15, key: f.id });
                    setSearch('');
                    setSearchOpen(false);
                  }}
                >
                  <Building2 className="size-4 shrink-0 text-coral-500" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">{f.name}</span>
                    <span className="block truncate text-xs text-stone-500">
                      {f.categoryName}
                      {f.municipalityName ? ` · ${f.municipalityName}` : ''}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </div>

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
              <h1 className="truncate text-xl font-semibold">{area ? area.name : 'Philippines'}</h1>
              {area ? <span className="shrink-0 text-xs text-sun-300">{LEVEL_LABEL[area.level]}</span> : null}
            </div>
            {area ? (
              <dl className="mt-3 grid grid-cols-3 gap-2">
                {[
                  { label: 'People', value: formatNumber(area.population) },
                  { label: 'Facilities', value: formatNumber(facilitiesInArea) },
                  { label: 'Per 10k', value: per10k === null ? '—' : formatNumber(per10k, 1) },
                ].map((s) => (
                  <div key={s.label} className="rounded-xl bg-white/10 px-2 py-1.5 text-center">
                    <dt className="text-[10px] font-medium uppercase tracking-wider text-white/55">{s.label}</dt>
                    <dd className="tabular text-sm font-semibold">{s.value}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-1 text-xs text-white/55">Tap an area on the map to zoom in.</p>
            )}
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
          {facilityId ? <FacilityCard id={facilityId} scope="public" onClose={() => setFacilityId(null)} /> : null}

          {tab === 'layers' ? (
            <>
              <GroupHighlighter groups={groups} highlight={highlight} onHighlight={setHighlight} showOthers={showOthers} onShowOthers={setShowOthers} />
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
                <div className="flex flex-col items-center rounded-2xl border border-dashed border-sand-300 px-4 py-6 text-center">
                  <span className="flex size-11 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
                    <Navigation className="size-5" aria-hidden />
                  </span>
                  <p className="mt-2 text-sm font-semibold text-ink">Choose a starting point</p>
                  <p className="text-xs text-stone-500">Straight-line distance to the closest facilities.</p>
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
                      onClick={() => {
                        setFacilityId(n.id);
                        setFlyTarget({ lon: n.lon, lat: n.lat, zoom: 15, key: n.id });
                      }}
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
