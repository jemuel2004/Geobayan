'use client';

import * as maplibregl from 'maplibre-gl';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Basemap } from '@/lib/basemaps';
import { fullScale } from '@/lib/classify';
import { LABEL_FONT, mapGround } from '@/lib/map-style';
import { NO_DATA } from '@/lib/palette';
import type { FeatureCollection } from '@/lib/types';
import { bboxOf, diagonalMeters, showLand, zoomToFit, type BBox } from './camera';
import { labelPoint } from './label-point';
import type { Tint } from './map-legend';
import { AREAS, facilityAt, NAMES, safeRemove, useMap, useMapLook, useMapOrNull } from './map-view';
import { blend, inkOn, useMapColors } from './use-map-colors';

type Polygon = number[][][];
const collection = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });

/** Height of the highest areas: this share of the diagonal of all areas shown. */
const HIGHEST = 0.042;

/** How much of an area's color covers the map, by zoom: nearly all from far away, less where streets should show. */
const COVER: [number, number][] = [
  [8, 0.95],
  [11, 0.8],
  [13, 0.5],
  [14.5, 0.14],
  [16, 0.05],
];
const coverAt = (zoom: number): number => {
  const next = COVER.findIndex(([z]) => z >= zoom);
  if (next <= 0) return next === 0 ? COVER[0]![1] : COVER.at(-1)![1];
  const [[z0, a], [z1, b]] = [COVER[next - 1]!, COVER[next]!];
  return a + ((zoom - z0) / (z1 - z0)) * (b - a);
};

/** Photos and hills show through the shading. */
const shareOf = (basemap: Basemap): number => (basemap.ground === 'photo' ? 0.58 : basemap.relief ? 0.68 : 1);

/**
 * The tint the shading has on the map at this moment, for a legend that shows the very same colors: how much of the
 * color is there, and the color of the land that shines through.
 */
export function useShadingTint(): Tint {
  const map = useMapOrNull();
  const { raised, raisedUntil, basemap, tone } = useMapLook();
  const [zoom, setZoom] = useState(0);
  useEffect(() => {
    if (!map) return;
    const read = () => setZoom(Math.round(map.getZoom() * 4) / 4);
    read();
    map.on('zoomend', read);
    return () => {
      map.off('zoomend', read);
    };
  }, [map]);
  const standing = raised && zoom < raisedUntil;
  const cover = coverAt(zoom) * shareOf(basemap);
  // Raised areas are solid; under a half-transparent one a photo has no single color.
  return { cover: standing || (basemap.ground === 'photo' && cover >= 0.15) ? 1 : cover, ground: mapGround(tone), standing, zoom };
}

/**
 * The parts of an area that are large enough to stand up (always at least its largest one). Thousands of islets would
 * rise as needles; they stay flat and keep their color.
 */
function solidParts(geometry: { type: string; coordinates: unknown } | null, smallest: number): { parts: Polygon[]; largest: Polygon | null } {
  if (!geometry) return { parts: [], largest: null };
  const parts = (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : []) as Polygon[];
  if (parts.length < 2) return { parts, largest: parts[0] ?? null };
  const sizes = parts.map((part) => {
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [x, y] of part[0] as [number, number][]) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    return Math.hypot(x1 - x0, y1 - y0);
  });
  const largest = Math.max(...sizes);
  return { parts: parts.filter((_, i) => sizes[i]! >= smallest || sizes[i] === largest), largest: parts[sizes.indexOf(largest)]! };
}

export interface ChoroplethLayerProps<P extends { psgc_code: string }> {
  id: string;
  data: FeatureCollection<P> | null | undefined;
  /** Fill color for an area, from the palette (null = no data). Memoize it (useCallback). */
  fillFor: (props: P) => string | null;
  /**
   * The value areas rise by in the 3D view (null = flat). Heights are relative to the areas shown, so a country of
   * regions and a town of barangays both read well. Memoize it (useCallback).
   */
  heightFor?: (props: P) => number | null;
  /** Name and value that stand on a raised area. Memoize it (useCallback). */
  labelFor?: (props: P) => [name: string, value: string];
  selectedCode?: string | null;
  /** Lights an area up as if the pointer were on it, e.g. from a list beside the map. */
  pointedCode?: string | null;
  onSelect?: (props: P) => void;
  /** Hover text (plain text, escaped by MapLibre). */
  tooltip?: (props: P) => string;
  /** Fit the map to the data whenever it changes. */
  fit?: boolean;
}

/** Area polygons colored client-side, drawn below the names and the facility points. */
export function ChoroplethLayer<P extends { psgc_code: string }>({
  id,
  data,
  fillFor,
  heightFor,
  labelFor,
  selectedCode,
  pointedCode,
  onSelect,
  tooltip,
  fit = true,
}: ChoroplethLayerProps<P>) {
  const map = useMap();
  const color = useMapColors();
  const { basemap, raised, setAreasUntil, fitted } = useMapLook();
  const handlers = useRef({ onSelect, tooltip });
  handlers.current = { onSelect, tooltip };
  const source = `${id}-src`;
  const solidSource = `${id}-solid-src`;
  const topSource = `${id}-top-src`;
  const fillId = `${id}-fill`;
  const extrusionId = `${id}-3d`;
  const topId = `${id}-top`;
  const lineId = `${id}-line`;
  const selectedId = `${id}-selected`;
  const stands = raised && Boolean(heightFor);
  const bounds = useMemo(() => (data?.features.length ? bboxOf(data) : null), [data]);

  const flat = useMemo(() => {
    if (!data) return null;
    const fills = data.features.map((f) => color(fillFor(f.properties) ?? NO_DATA));
    return {
      type: 'FeatureCollection' as const,
      features: data.features.map((f, i) => ({ ...f, properties: { ...f.properties, _fill: fills[i] } })),
    };
  }, [data, fillFor, color]);

  // The same areas standing up, with a point on top of each for its name; only made when the 3D view needs them.
  const [solid, tops] = useMemo(() => {
    if (!flat || !data || !stands || !heightFor || !bounds) return [null, null];
    const values = data.features.map((f) => heightFor(f.properties));
    const full = fullScale(values);
    const highest = Math.max(300, diagonalMeters(bounds) * HIGHEST);
    const smallest = Math.hypot(bounds[2] - bounds[0], bounds[3] - bounds[1]) * 0.014;
    const ink = color('var(--text-color-ink)');
    const blocks: GeoJSON.Feature[] = [];
    const names: GeoJSON.Feature[] = [];
    flat.features.forEach((f, i) => {
      const v = values[i] ?? 0;
      const _h = (v > 0 && full > 0 ? Math.max(0.04, Math.min(1, v / full)) : 0.015) * highest;
      const { parts, largest } = solidParts(f.geometry, smallest);
      blocks.push({
        type: 'Feature',
        properties: { ...f.properties, _h, _lit: blend(f.properties._fill!, ink, 0.28) },
        geometry: { type: 'MultiPolygon', coordinates: parts },
      });
      if (!labelFor || !largest) return;
      const [_name, _value] = labelFor(f.properties);
      const { ink: _ink, edge: _edge } = inkOn(f.properties._fill!);
      // Where names would cover each other, the taller area keeps its own.
      names.push({ type: 'Feature', properties: { _name, _value, _h, _ink, _edge, _order: -v }, geometry: { type: 'Point', coordinates: labelPoint(largest) } });
    });
    return [collection(blocks), collection(names)];
  }, [flat, data, stands, heightFor, labelFor, bounds, color]);

  useEffect(() => {
    map.addSource(source, { type: 'geojson', data: collection([]), promoteId: 'psgc_code' });
    map.addSource(solidSource, { type: 'geojson', data: collection([]), promoteId: 'psgc_code' });
    map.addSource(topSource, { type: 'geojson', data: collection([]) });
    map.addLayer({ id: fillId, type: 'fill', source, paint: { 'fill-color': ['get', '_fill'] } }, AREAS);
    map.addLayer(
      {
        id: lineId,
        type: 'line',
        source,
        layout: { 'line-join': 'round' },
        paint: {
          // The area under the pointer gets a clear outline.
          'line-width': ['interpolate', ['linear'], ['zoom'], 6, ['case', ['boolean', ['feature-state', 'hover'], false], 2, 0.6], 12, ['case', ['boolean', ['feature-state', 'hover'], false], 2.5, 1.4]],
        },
      },
      AREAS,
    );
    map.addLayer({ id: selectedId, type: 'line', source, filter: ['==', ['get', 'psgc_code'], ''], layout: { 'line-join': 'round' }, paint: { 'line-width': 2.5 } }, AREAS);
    map.addLayer({ id: extrusionId, type: 'fill-extrusion', source: solidSource, paint: { 'fill-extrusion-vertical-gradient': true } }, AREAS);
    map.addLayer(
      {
        id: topId,
        type: 'symbol',
        source: topSource,
        layout: {
          'text-field': ['format', ['get', '_name'], {}, '\n', {}, ['get', '_value'], { 'font-scale': 1.1 }],
          'text-font': LABEL_FONT,
          'text-size': ['interpolate', ['linear'], ['zoom'], 4, 10, 6, 12, 12, 13],
          // Narrow labels on a phone, where the edge of the map is never far.
          'text-max-width': map.getContainer().clientWidth < 640 ? 5.5 : 9,
          'text-line-height': 1.15,
          'text-padding': 3,
          'symbol-sort-key': ['get', '_order'],
        },
        paint: { 'text-color': ['get', '_ink'], 'text-halo-color': ['get', '_edge'], 'text-halo-width': 1.5, 'text-halo-blur': 0.4 },
      },
      NAMES,
    );
    return () => {
      safeRemove(map, [topId], topSource);
      safeRemove(map, [extrusionId, selectedId, lineId, fillId], source);
      safeRemove(map, [], solidSource);
    };
  }, [map, source, solidSource, topSource, fillId, extrusionId, topId, lineId, selectedId]);

  useEffect(() => {
    if (!map.getLayer(lineId)) return;
    const [ink, surface] = [color('var(--text-color-ink)'), color('var(--color-surface)')];
    map.setPaintProperty(lineId, 'line-color', ['case', ['boolean', ['feature-state', 'hover'], false], ink, surface]);
    map.setPaintProperty(selectedId, 'line-color', ink);
  }, [map, lineId, selectedId, color]);

  useEffect(() => {
    (map.getSource(source) as maplibregl.GeoJSONSource | undefined)?.setData((flat ?? collection([])) as unknown as GeoJSON.FeatureCollection);
  }, [map, source, flat]);
  useEffect(() => {
    (map.getSource(solidSource) as maplibregl.GeoJSONSource | undefined)?.setData(solid ?? collection([]));
    (map.getSource(topSource) as maplibregl.GeoJSONSource | undefined)?.setData(tops ?? collection([]));
  }, [map, solidSource, topSource, solid, tops]);

  /** A little closer than the zoom at which all areas fit the map: there the raised ones sink into the ground. */
  const sink = useMemo(() => (bounds ? Math.min(13.2, zoomToFit(map, bounds) + 1.6) : 0), [map, bounds]);
  useEffect(() => {
    setAreasUntil({ raised: stands ? sink + 1 : 0, shaded: sink });
    return () => setAreasUntil({ raised: 0, shaded: 0 });
  }, [setAreasUntil, stands, sink]);

  // Flat: shading that fades towards street level; lighter over photos. Raised: the same shading lies under the blocks,
  // for the islets, and takes over as they sink.
  useEffect(() => {
    if (!map.getLayer(fillId)) return;
    const share = shareOf(basemap);
    map.setPaintProperty(fillId, 'fill-opacity', ['interpolate', ['linear'], ['zoom'], ...COVER.flatMap(([zoom, cover]) => [zoom, cover * share])] as unknown as maplibregl.ExpressionSpecification);
    const selected = ['==', ['get', 'psgc_code'], selectedCode ?? ''];
    map.setPaintProperty(extrusionId, 'fill-extrusion-color', [
      'case',
      ['any', ['boolean', ['feature-state', 'hover'], false], selected],
      ['get', '_lit'],
      ['get', '_fill'],
    ] as unknown as maplibregl.ExpressionSpecification);
    const height = ['interpolate', ['linear'], ['zoom'], sink, ['get', '_h'], sink + 1.4, 0] as unknown as maplibregl.ExpressionSpecification;
    map.setPaintProperty(extrusionId, 'fill-extrusion-height', height);
    map.setLayoutProperty(topId, 'symbol-height-offset', height);
    map.setPaintProperty(topId, 'text-opacity', ['interpolate', ['linear'], ['zoom'], sink + 0.5, 1, sink + 1, 0]);
    map.setLayoutProperty(topId, 'visibility', stands ? 'visible' : 'none');
    map.setLayerZoomRange(topId, 0, stands ? sink + 1 : 24);
    map.setPaintProperty(extrusionId, 'fill-extrusion-opacity', ['interpolate', ['linear'], ['zoom'], sink + 0.6, 1, sink + 1.4, 0]);
    map.setLayoutProperty(extrusionId, 'visibility', stands ? 'visible' : 'none');
    map.setLayerZoomRange(extrusionId, 0, stands ? sink + 1.4 : 24);
  }, [map, fillId, extrusionId, topId, basemap, stands, sink, selectedCode, color]);

  const shown = useRef<BBox | null>(null);
  useEffect(() => {
    if (!fit || !bounds) return;
    // Only new areas move the map, not a new shading of the same ones.
    if (shown.current?.join() === bounds.join()) return;
    shown.current = bounds;
    fitted.current = bounds;
    showLand(map, bounds, { margin: 40, maxZoom: 14 });
  }, [map, bounds, fit, fitted]);

  useEffect(() => {
    if (map.getLayer(selectedId)) map.setFilter(selectedId, ['==', ['get', 'psgc_code'], selectedCode ?? '']);
  }, [map, selectedId, selectedCode, flat]);

  const light = useRef<(code: string | null) => void>(() => {});
  useEffect(() => light.current(pointedCode ?? null), [pointedCode]);

  useEffect(() => {
    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8, maxWidth: '280px' });
    let hovered: string | null = null;
    const hover = (code: string | null) => {
      if (code === hovered) return;
      for (const [target, on] of [[hovered, false], [code, true]] as const) {
        if (target === null) continue;
        for (const s of [source, solidSource]) if (map.getSource(s)) map.setFeatureState({ source: s, id: target }, { hover: on });
      }
      hovered = code;
    };
    light.current = hover;
    // What the eye sees on top: a facility, else a raised area, else a flat one.
    const areaAt = (point: maplibregl.Point): P | null => {
      if (facilityAt(map, point)) return null;
      const top = map.queryRenderedFeatures(point, { layers: [extrusionId, fillId].filter((l) => map.getLayer(l)) })[0];
      return top ? (top.properties as P) : null;
    };
    let pointed = false;
    const leave = () => {
      hover(null);
      popup.remove();
      if (pointed) map.getCanvas().style.cursor = '';
      pointed = false;
    };
    let frame = 0;
    const onMove = (e: maplibregl.MapMouseEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (map.isMoving()) return leave();
        const props = areaAt(e.point);
        if (!props) return leave();
        hover(props.psgc_code);
        if (handlers.current.onSelect && !map.getCanvas().style.cursor) {
          map.getCanvas().style.cursor = 'pointer';
          pointed = true;
        }
        const tip = handlers.current.tooltip?.(props);
        if (tip) popup.setLngLat(e.lngLat).setText(tip).addTo(map);
      });
    };
    const onClick = (e: maplibregl.MapMouseEvent) => {
      const props = areaAt(e.point);
      if (!props || !handlers.current.onSelect) return;
      // The page shows the area now; on a touch screen the tooltip would stay behind.
      cancelAnimationFrame(frame);
      leave();
      handlers.current.onSelect(props);
    };
    const onOut = () => {
      cancelAnimationFrame(frame);
      leave();
    };
    map.on('mousemove', onMove);
    map.on('mouseout', onOut);
    map.on('click', onClick);
    return () => {
      cancelAnimationFrame(frame);
      map.off('mousemove', onMove);
      map.off('mouseout', onOut);
      map.off('click', onClick);
      popup.remove();
    };
  }, [map, fillId, extrusionId, source, solidSource]);

  return null;
}
