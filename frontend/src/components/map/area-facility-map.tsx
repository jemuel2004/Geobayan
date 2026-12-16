'use client';

import { OTHER } from '@/lib/palette';
import type { BoundaryProps, FeatureCollection, Group } from '@/lib/types';
import { AreaLegends } from './area-legends';
import { AREA_METRICS, useAreaShading, type AreaMetric } from './area-metrics';
import type { Land } from './camera';
import { ChoroplethLayer } from './choropleth-layer';
import { FacilityLayer } from './facility-layer';
import { groupColor } from './groups';
import { FlyTo, PickPoint, SelectedMarker } from './map-helpers';
import { MapView } from './map-view';
import { NumberedPins, type Place } from './numbered-pins';

export interface AreaFacilityMapProps {
  scope: 'public' | 'admin';
  metric: AreaMetric;
  /** Names the shading in the legend and tooltips, e.g. when it counts only some facilities (default: the metric's). */
  metricLabel?: string;
  boundaries: FeatureCollection<BoundaryProps> | undefined;
  selectedArea: string | null;
  /** An area pointed at outside the map, e.g. in a list. */
  pointedArea?: string | null;
  onAreaClick: (code: string) => void;
  highlight: (string | null)[];
  showOthers: boolean;
  groups: Group[];
  categories?: string[];
  /** The area whose facilities are on the map (undefined = the whole country). */
  within?: string | null;
  onFacility: (id: number, point: { lon: number; lat: number }) => void;
  /** A click anywhere is a place to start from, not an area or a facility. */
  picking?: boolean;
  onPick?: (p: Place) => void;
  /** A starting point and what is nearest to it, as numbered pins. */
  nearest?: { origin: Place; places: Place[]; active: number | null; onSelect: (index: number) => void } | null;
  flyTarget: { lon: number; lat: number; zoom?: number; key?: string | number } | null;
  /**
   * What the camera shows, e.g. the selected area's own bounds: it starts moving as soon as they are known (before its
   * sub-areas have loaded) and returns to the home view when cleared. Undefined: zoom to the areas shown whenever they
   * change.
   */
  focus?: Land | null;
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
  /** Tilted for everyone who has not chosen the flat map before. */
  prefer3D?: boolean;
  /** The full-screen button (default true). */
  fullscreen?: boolean;
}

/** Areas shaded, and in 3D raised, by a measure (quantile classes of one hue), with the facilities on top. */
export default function AreaFacilityMap(props: AreaFacilityMapProps) {
  const { boundaries, metric } = props;
  const metricLabel = props.metricLabel ?? AREA_METRICS[metric].label;
  const shading = useAreaShading(boundaries, metric);

  const coloredGroups = props.highlight
    .map((code) => (code ? props.groups.find((g) => g.code === code) : undefined))
    .filter((g): g is Group => Boolean(g));
  const facilityLegend = [
    ...coloredGroups.map((g) => ({ label: g.name, color: groupColor(g.code, props.highlight) })),
    ...(props.showOthers && coloredGroups.length ? [{ label: 'Other facilities', color: OTHER }] : []),
  ];

  return (
    <MapView
      center={props.center}
      zoom={props.zoom}
      home
      fitBounds={props.focus}
      fitAbove={props.nearest ? 56 : undefined}
      padding={props.padding}
      threeD
      prefer3D={props.prefer3D}
      fullscreen={props.fullscreen}
      locate
      onLocate={props.onLocate}
      className="h-full w-full"
    >
      <ChoroplethLayer
        id="areas"
        data={boundaries}
        fillFor={shading.fillFor}
        // Flat while a place is being picked: on a raised area the point under the finger is not the one it seems to be.
        heightFor={props.picking ? undefined : shading.value}
        labelFor={shading.labelFor}
        fit={props.focus === undefined ? props.fitAreas ?? true : false}
        selectedCode={props.selectedArea}
        pointedCode={props.pointedArea}
        onSelect={props.picking ? undefined : (p) => props.onAreaClick(p.psgc_code)}
        tooltip={props.picking ? undefined : (p) => `${p.name} · ${metricLabel}: ${shading.format(shading.value(p))}`}
      />
      <FacilityLayer
        scope={props.scope}
        categories={props.categories}
        highlightGroups={props.highlight}
        showOthers={props.showOthers}
        area={props.within}
        onSelect={props.picking ? undefined : props.onFacility}
      />
      {props.nearest ? <NumberedPins {...props.nearest} /> : null}
      <SelectedMarker point={props.selectedPoint ?? null} />
      {props.onPick ? <PickPoint enabled={Boolean(props.picking)} onPick={props.onPick} /> : null}
      <FlyTo target={props.flyTarget} />
      <AreaLegends title={metricLabel} shading={shading} facilities={facilityLegend} position={props.legendPosition} />
    </MapView>
  );
}
