'use client';

import clsx from 'clsx';
import { useCallback, useMemo, useState } from 'react';
import { classify, colorFor, legendDigits, legendFor } from '@/lib/classify';
import { formatNumber } from '@/lib/format';
import { CLUSTER, OTHER } from '@/lib/palette';
import type { BoundaryProps, FeatureCollection, Group } from '@/lib/types';
import { ChoroplethLayer } from './choropleth-layer';
import { FacilityLayer } from './facility-layer';
import { groupColor } from './groups';
import { FlyTo, PickPoint, PointMarker, SelectedMarker } from './map-helpers';
import { MapLegend, MapOverlay } from './map-legend';
import { MapView, type BBox } from './map-view';

export const AREA_METRICS = {
  per10k: {
    label: 'Facilities per 10,000 people',
    digits: 1,
    value: (p: BoundaryProps) => (p.population ? (p.facilities / p.population) * 10000 : null),
  },
  density: {
    label: 'People per km²',
    digits: 0,
    value: (p: BoundaryProps) => (p.population && p.area_km2 ? p.population / p.area_km2 : null),
  },
  population: { label: 'Population', digits: 0, value: (p: BoundaryProps) => p.population },
  facilities: { label: 'Facilities', digits: 0, value: (p: BoundaryProps) => p.facilities },
} as const;
export type AreaMetric = keyof typeof AREA_METRICS;

export interface AreaFacilityMapProps {
  scope: 'public' | 'admin';
  metric: AreaMetric;
  /** Names the shading in the legend and tooltips, e.g. when it counts only some facilities (default: the metric's). */
  metricLabel?: string;
  boundaries: FeatureCollection<BoundaryProps> | undefined;
  selectedArea: string | null;
  onAreaClick: (code: string) => void;
  highlight: (string | null)[];
  showOthers: boolean;
  groups: Group[];
  categories?: string[];
  vectorTiles: boolean;
  clusterBelowZoom: number;
  dataVersion: number;
  onFacility: (id: number, point: { lon: number; lat: number }) => void;
  onTruncated: (t: boolean) => void;
  picking?: boolean;
  onPick?: (p: { lon: number; lat: number }) => void;
  origin?: { lon: number; lat: number } | null;
  flyTarget: { lon: number; lat: number; zoom?: number; key?: string | number } | null;
  /**
   * The selected area's own bounds: the camera starts moving as soon as they are known (before its sub-areas have
   * loaded) and returns to the home view when cleared. Undefined: zoom to the areas shown whenever they change.
   */
  focus?: BBox | null;
  /** Zoom to the areas whenever they change (default true; used when `focus` is not given). Off while a linked
   *  facility is in focus, so the first load of the areas does not zoom back out over it. */
  fitAreas?: boolean;
  /** The selected facility, ringed on the map. */
  selectedPoint?: { lon: number; lat: number } | null;
  onLocate?: (p: { lon: number; lat: number }) => void;
  /** Space covered by panels drawn over the map. */
  padding?: { top?: number; right?: number; bottom?: number; left?: number };
  center: [number, number];
  zoom: number;
  /** Where the legends float (keep them clear of panels drawn over the map). */
  legendPosition?: 'bottom-left' | 'bottom-right';
  /** Hide the legends on phones (something else uses the bottom of the map for now). */
  legendHiddenOnPhone?: boolean;
}

/** Choropleth of areas (sequential blue, quantile classes) with facility points on top. */
export default function AreaFacilityMap(props: AreaFacilityMapProps) {
  const { boundaries, metric } = props;
  const m = AREA_METRICS[metric];
  const metricLabel = props.metricLabel ?? m.label;
  const classes = useMemo(
    () => classify((boundaries?.features ?? []).map((f) => m.value(f.properties)).filter((v): v is number => v !== null)),
    [boundaries, m],
  );
  const fillFor = useCallback((p: BoundaryProps) => colorFor(m.value(p), classes), [m, classes]);
  const digits = useMemo(() => legendDigits(classes, m.digits), [classes, m]);
  const areaLegend = useMemo(() => legendFor(classes, (n) => formatNumber(n, digits)), [classes, digits]);
  // Below 1024px the two legends would cover half the map: they fold behind a "Legend" button.
  const [legendOpen, setLegendOpen] = useState(false);

  const coloredGroups = props.highlight
    .map((code) => (code ? props.groups.find((g) => g.code === code) : undefined))
    .filter((g): g is Group => Boolean(g));
  const facilityLegend = [
    ...coloredGroups.map((g) => ({ label: g.name, color: groupColor(g.code, props.highlight) })),
    ...(props.showOthers ? [{ label: coloredGroups.length ? 'Other facilities' : 'All facilities', color: OTHER }] : []),
    { label: 'Group of facilities (zoom in)', color: CLUSTER },
  ];

  const home = useMemo(() => ({ center: props.center, zoom: props.zoom }), [props.center, props.zoom]);

  return (
    <MapView
      center={props.center}
      zoom={props.zoom}
      home={home}
      fitBounds={props.focus}
      padding={props.padding}
      threeD
      locate
      onLocate={props.onLocate}
      authenticated={props.scope === 'admin'}
      className="h-full w-full"
    >
      <ChoroplethLayer
        id="areas"
        data={boundaries}
        fillFor={fillFor}
        heightFor={m.value}
        fillOpacity={0.55}
        fit={props.focus === undefined ? props.fitAreas ?? true : false}
        selectedCode={props.selectedArea}
        onSelect={(p) => {
          if (!props.picking) props.onAreaClick(p.psgc_code);
        }}
        tooltip={(p) => {
          const v = m.value(p);
          return `${p.name} · ${metricLabel}: ${v === null ? 'no data' : formatNumber(v, digits)}`;
        }}
      />
      <FacilityLayer
        scope={props.scope}
        categories={props.categories}
        highlightGroups={props.highlight}
        showOthers={props.showOthers}
        vectorTiles={props.vectorTiles}
        clusterBelowZoom={props.clusterBelowZoom}
        dataVersion={props.dataVersion}
        onSelect={props.onFacility}
        onTruncated={props.onTruncated}
      />
      <PointMarker id="origin-point" point={props.origin ?? null} />
      <SelectedMarker point={props.selectedPoint ?? null} />
      {props.onPick ? <PickPoint enabled={Boolean(props.picking)} onPick={props.onPick} /> : null}
      <FlyTo target={props.flyTarget} />
      <MapOverlay position={props.legendPosition ?? 'bottom-left'} className={props.legendHiddenOnPhone ? 'max-lg:hidden' : undefined}>
        <div id="map-legends" className={clsx('flex flex-col gap-2', !legendOpen && 'max-lg:hidden')}>
          <MapLegend title="Facilities" items={facilityLegend} />
          <MapLegend title={metricLabel} items={areaLegend} note="Shading compares the areas shown (quantile classes)." />
        </div>
        <button
          type="button"
          onClick={() => setLegendOpen((o) => !o)}
          aria-expanded={legendOpen}
          aria-controls="map-legends"
          className={clsx(
            'pointer-events-auto min-h-10 rounded-full bg-white/95 px-4 text-sm font-semibold text-stone-700 shadow-soft ring-1 ring-stone-200 hover:text-ink lg:hidden',
            props.legendPosition === 'bottom-right' ? 'self-end' : 'self-start',
          )}
        >
          {legendOpen ? 'Hide legend' : 'Legend'}
        </button>
      </MapOverlay>
    </MapView>
  );
}
