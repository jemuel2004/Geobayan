'use client';

import { ArrowUpRight, Map as MapIcon, Pencil } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { AreaPicker } from '@/components/area-picker';
import { CategorySelect } from '@/components/category-select';
import { AREA_METRICS, type AreaMetric } from '@/components/map/area-facility-map';
import { GroupHighlighter } from '@/components/map/group-highlighter';
import { DEFAULT_HIGHLIGHT } from '@/components/map/groups';
import { ButtonLink } from '@/components/ui/button';
import { Alert, LoadingBlock } from '@/components/ui/feedback';
import { Field, Select } from '@/components/ui/field';
import { InfoTip } from '@/components/ui/info-tip';
import { FacilityCard } from '@/features/public/facility-card';
import { qs, useApi } from '@/lib/api';
import { PH_VIEW } from '@/lib/config';
import { formatNumber, LEVEL_LABEL } from '@/lib/format';
import { settingValue, useCategories, usePublicConfig } from '@/lib/hooks';
import type { AreaDetail, BoundaryProps, FeatureCollection, Level } from '@/lib/types';

const AreaFacilityMap = dynamic(() => import('@/components/map/area-facility-map'), {
  ssr: false,
  loading: () => <LoadingBlock label="Loading map…" className="h-full" />,
});

const NEXT_LEVEL: Record<Level, Level | null> = { region: 'province', province: 'municipality', municipality: 'barangay', barangay: null };

export function GisMapView() {
  const { data: cfg } = usePublicConfig();
  const config = cfg?.data;
  const view = settingValue(config, 'map.default_view', PH_VIEW);
  const { categories, groups } = useCategories();

  const [areaCode, setAreaCode] = useState('');
  const [metric, setMetric] = useState<AreaMetric>('per10k');
  const [category, setCategory] = useState('');
  const [highlight, setHighlight] = useState<(string | null)[]>(DEFAULT_HIGHLIGHT);
  const [showOthers, setShowOthers] = useState(true);
  // Deep link: /admin/map?facility=ID opens that facility and flies to it.
  const params = useSearchParams();
  const initialFacility = Number(params.get('facility')) || null;
  const [facilityId, setFacilityId] = useState<number | null>(initialFacility);
  const [selectedPoint, setSelectedPoint] = useState<{ lon: number; lat: number } | null>(null);
  const [flyTarget, setFlyTarget] = useState<{ lon: number; lat: number; zoom?: number; key?: number } | null>(null);
  const [truncated, setTruncated] = useState(false);
  const { data: deepFacility } = useApi<{ data: { lat: number; lon: number } }>(initialFacility ? `/facilities/${initialFacility}` : null);
  useEffect(() => {
    if (deepFacility?.data && initialFacility) {
      const p = { lon: Number(deepFacility.data.lon), lat: Number(deepFacility.data.lat) };
      setSelectedPoint(p);
      setFlyTarget({ ...p, zoom: 16, key: initialFacility });
    }
  }, [deepFacility, initialFacility]);

  // The loaded area can still be the previous one while the next loads: the panel and the camera use only a match.
  const { data: areaData } = useApi<{ data: AreaDetail }>(areaCode ? `/boundaries/${areaCode}` : null);
  const loadedArea = areaCode ? areaData?.data ?? null : null;
  const area = loadedArea && loadedArea.psgcCode === areaCode ? loadedArea : null;
  const [focus, setFocus] = useState<[number, number, number, number] | null>(null);
  useEffect(() => {
    if (!areaCode) setFocus(null);
    else if (area?.bbox) setFocus(area.bbox);
  }, [areaCode, area]);
  const boundaryQuery = useMemo(() => {
    if (!areaCode) return { level: 'region' as Level, parent: undefined };
    if (!loadedArea) return null;
    const next = NEXT_LEVEL[loadedArea.level];
    return next ? { level: next, parent: loadedArea.psgcCode } : { level: 'barangay' as Level, parent: loadedArea.municipalityPsgc ?? undefined };
  }, [areaCode, loadedArea]);
  const { data: boundaries } = useApi<FeatureCollection<BoundaryProps>>(
    boundaryQuery ? `/boundaries/geojson${qs({ level: boundaryQuery.level, parent: boundaryQuery.parent, categories: category || undefined })}` : null,
  );

  const facilitiesInArea = area?.facilityCounts.reduce((s, c) => s + c.count, 0) ?? null;
  const categoryList = useMemo(() => (category ? [category] : undefined), [category]);

  return (
    // lg:flex-none: in the page's flex column, flex-1 would override the height and let the map grow with the
    // sidebar; this way the map fills the window and the sidebar scrolls on its own.
    <div className="flex flex-1 flex-col lg:h-[calc(100dvh-4rem)] lg:flex-none lg:flex-row">
      <aside className="thin-scroll-light order-2 w-full shrink-0 space-y-4 overflow-y-auto border-r border-stone-200/70 bg-sand-50 p-4 lg:order-1 lg:w-[360px] lg:p-5">
        <div className="flex items-center gap-2.5">
          <MapIcon className="size-6 shrink-0 text-brand-600" aria-hidden />
          <h1 className="text-xl font-semibold text-ink">GIS map</h1>
          <InfoTip label="About this map">
            Click an area to drill down, or use 3D to raise each area by the chosen measure. Shows facilities from every dataset, published or not.
          </InfoTip>
        </div>
        <div className="space-y-3 rounded-2xl border border-stone-200/80 bg-white p-4 shadow-soft">
          <Field label="Area">
            <AreaPicker value={areaCode} onChange={setAreaCode} maxLevel="barangay" nationalLabel="Philippines (all regions)" />
          </Field>
          <Field label="Shade areas by">
            <Select value={metric} onChange={(e) => setMetric(e.target.value as AreaMetric)}>
              {Object.entries(AREA_METRICS).map(([key, m]) => (
                <option key={key} value={key}>
                  {m.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Facility category" hint="Filters points and the facility counts used for shading.">
            <CategorySelect categories={categories} groups={groups} value={category} onChange={setCategory} placeholder="All categories" allowEmpty />
          </Field>
        </div>

        {facilityId ? (
          <FacilityCard
            id={facilityId}
            scope="admin"
            onClose={() => {
              setFacilityId(null);
              setSelectedPoint(null);
            }}
            actions={
              <ButtonLink href={`/admin/facilities?edit=${facilityId}`} size="sm" variant="secondary" icon={<Pencil className="size-3.5" />}>
                Edit facility
              </ButtonLink>
            }
          />
        ) : null}

        {area ? (
          <div className="rounded-2xl border border-stone-200/80 bg-white p-4 shadow-soft">
            <p className="text-[11px] font-bold uppercase tracking-wider text-leaf-600">{LEVEL_LABEL[area.level]}</p>
            <h2 className="text-lg font-semibold text-ink">{area.name}</h2>
            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
              <dt className="text-stone-500">Population</dt>
              <dd className="tabular text-right">{formatNumber(area.population)}</dd>
              <dt className="text-stone-500">Area</dt>
              <dd className="tabular text-right">{formatNumber(area.areaKm2, 1)} km²</dd>
              <dt className="text-stone-500">Facilities</dt>
              <dd className="tabular text-right">{formatNumber(facilitiesInArea)}</dd>
              <dt className="text-stone-500">PSGC</dt>
              <dd className="tabular text-right">{area.psgcCode}</dd>
            </dl>
            {area.level !== 'barangay' ? (
              <div className="mt-3 flex flex-wrap gap-2">
                <Link className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline" href={`/admin/accessibility?area=${area.psgcCode}`}>
                  Accessibility <ArrowUpRight className="size-3.5" aria-hidden />
                </Link>
                <Link className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline" href={`/admin/gaps?area=${area.psgcCode}`}>
                  Gap analysis <ArrowUpRight className="size-3.5" aria-hidden />
                </Link>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="rounded-2xl border border-stone-200/80 bg-white p-4 shadow-soft">
          <GroupHighlighter groups={groups} highlight={highlight} onHighlight={setHighlight} showOthers={showOthers} onShowOthers={setShowOthers} />
          {truncated ? <Alert tone="info" className="mt-3">Showing the first 10,000 facilities in view. Zoom in to see all.</Alert> : null}
        </div>
      </aside>
      <div className="order-1 h-[65vh] min-h-[440px] flex-1 lg:order-2 lg:h-auto">
        <AreaFacilityMap
          scope="admin"
          metric={metric}
          boundaries={boundaries}
          selectedArea={areaCode || null}
          onAreaClick={setAreaCode}
          highlight={highlight}
          showOthers={showOthers}
          groups={groups}
          categories={categoryList}
          vectorTiles={config?.capabilities.vectorTiles ?? false}
          clusterBelowZoom={config?.capabilities.clusterBelowZoom ?? 11}
          dataVersion={config?.dataVersion ?? 0}
          onFacility={(id, p) => {
            setFacilityId(id);
            setSelectedPoint(p);
          }}
          onTruncated={setTruncated}
          flyTarget={flyTarget}
          focus={focus}
          selectedPoint={selectedPoint}
          center={view.center}
          zoom={view.zoom}
        />
      </div>
    </div>
  );
}
