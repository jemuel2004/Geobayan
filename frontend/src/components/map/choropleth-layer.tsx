'use client';

import * as maplibregl from 'maplibre-gl';
import { useEffect, useMemo, useRef } from 'react';
import { NO_DATA } from '@/lib/palette';
import type { FeatureCollection } from '@/lib/types';
import { bboxOf, FLIGHT, firstFacilityLayer, safeRemove, useBasemap, useIs3D, useMap, type BBox } from './map-view';

/** Great-circle length of a bbox diagonal, in meters. */
function diagonalMeters([minX, minY, maxX, maxY]: BBox): number {
  const rad = Math.PI / 180;
  const dLat = (maxY - minY) * rad;
  const dLon = (maxX - minX) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(minY * rad) * Math.cos(maxY * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(a)));
}

export interface ChoroplethLayerProps<P extends { psgc_code: string }> {
  id: string;
  data: FeatureCollection<P> | null | undefined;
  /** Fill color for an area (null = no data). Memoize it (useCallback). */
  fillFor: (props: P) => string | null;
  /**
   * The value areas rise by in the 3D view (null = flat). Heights are relative to the areas shown, so a country of
   * regions and a town of barangays both read well. Memoize it (useCallback).
   */
  heightFor?: (props: P) => number | null;
  fillOpacity?: number;
  selectedCode?: string | null;
  onSelect?: (props: P) => void;
  /** Hover text (plain text, escaped by MapLibre). */
  tooltip?: (props: P) => string;
  /** Fit the map to the data whenever it changes. */
  fit?: boolean;
  onBounds?: (bbox: BBox | null) => void;
}

/** Area polygons colored client-side, drawn below the facility points. */
export function ChoroplethLayer<P extends { psgc_code: string }>({
  id,
  data,
  fillFor,
  heightFor,
  fillOpacity = 0.7,
  selectedCode,
  onSelect,
  tooltip,
  fit = true,
}: ChoroplethLayerProps<P>) {
  const map = useMap();
  const handlers = useRef({ onSelect, tooltip });
  handlers.current = { onSelect, tooltip };
  const source = `${id}-src`;
  const fillId = `${id}-fill`;
  const extrusionId = `${id}-3d`;
  const lineId = `${id}-line`;
  const selectedId = `${id}-selected`;
  const is3D = useIs3D() && Boolean(heightFor);

  const prepared = useMemo(() => {
    if (!data) return null;
    // 3D heights: value / 95th percentile (one outlier does not flatten the rest), up to 8% of the data's diagonal.
    let heights: number[] | null = null;
    if (heightFor) {
      const values = data.features.map((f) => heightFor(f.properties));
      const positive = values.filter((v): v is number => v !== null && Number.isFinite(v) && v > 0).sort((a, b) => a - b);
      const top = positive.length ? positive[Math.min(positive.length - 1, Math.floor(positive.length * 0.95))]! : 0;
      const bbox = bboxOf(data);
      const maxH = Math.max(400, (bbox ? diagonalMeters(bbox) : 0) * 0.08);
      heights = values.map((v) => (v !== null && v > 0 && top > 0 ? Math.max(0.03, Math.min(1, v / top)) * maxH : 0));
    }
    return {
      type: 'FeatureCollection' as const,
      features: data.features.map((f, i) => ({
        ...f,
        properties: { ...f.properties, _fill: fillFor(f.properties) ?? NO_DATA, _h: heights?.[i] ?? 0 },
      })),
    };
  }, [data, fillFor, heightFor]);

  useEffect(() => {
    map.addSource(source, { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, promoteId: 'psgc_code' });
    const before = firstFacilityLayer(map);
    map.addLayer(
      { id: fillId, type: 'fill', source, paint: { 'fill-color': ['get', '_fill'], 'fill-opacity': fillOpacity } },
      before,
    );
    // Always present (hidden in 2D) so the hover and click handlers below never point at a missing layer.
    map.addLayer(
      {
        id: extrusionId,
        type: 'fill-extrusion',
        source,
        layout: { visibility: 'none' },
        paint: {
          'fill-extrusion-color': ['get', '_fill'],
          'fill-extrusion-height': ['get', '_h'],
          'fill-extrusion-base': 0,
          'fill-extrusion-opacity': 0.88,
          'fill-extrusion-vertical-gradient': true,
        },
      },
      before,
    );
    map.addLayer(
      {
        id: lineId,
        type: 'line',
        source,
        paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.6, 12, 1.4] },
      },
      before,
    );
    map.addLayer(
      {
        id: selectedId,
        type: 'line',
        source,
        filter: ['==', ['get', 'psgc_code'], ''],
        paint: { 'line-color': '#0b0b0b', 'line-width': 2.5 },
      },
      before,
    );
    return () => safeRemove(map, [selectedId, lineId, extrusionId, fillId], source);
  }, [map, source, fillId, extrusionId, lineId, selectedId, fillOpacity]);

  // Over satellite photos the shading is lighter so the ground stays visible; at street level it fades further,
  // so streets and names under a large area stay readable.
  const basemap = useBasemap();
  useEffect(() => {
    if (!map.getLayer(fillId)) return;
    const base = basemap.imagery ? fillOpacity * 0.65 : fillOpacity;
    map.setPaintProperty(fillId, 'fill-opacity', ['interpolate', ['linear'], ['zoom'], 12, base, 16, base * 0.35]);
  }, [map, fillId, fillOpacity, basemap]);

  // 3D: the areas rise (flat shading hidden underneath); 2D: flat shading.
  useEffect(() => {
    if (!map.getLayer(extrusionId)) return;
    map.setLayoutProperty(extrusionId, 'visibility', is3D ? 'visible' : 'none');
    map.setLayoutProperty(fillId, 'visibility', is3D ? 'none' : 'visible');
  }, [map, extrusionId, fillId, is3D]);

  useEffect(() => {
    const src = map.getSource(source) as maplibregl.GeoJSONSource | undefined;
    src?.setData((prepared ?? { type: 'FeatureCollection', features: [] }) as unknown as GeoJSON.FeatureCollection);
  }, [map, source, prepared]);

  useEffect(() => {
    if (!fit || !data?.features.length) return;
    const bbox = bboxOf(data);
    if (bbox) map.fitBounds(bbox, { padding: 40, maxZoom: 14, ...FLIGHT });
  }, [map, data, fit]);

  useEffect(() => {
    if (map.getLayer(selectedId)) map.setFilter(selectedId, ['==', ['get', 'psgc_code'], selectedCode ?? '']);
  }, [map, selectedId, selectedCode, prepared]);

  useEffect(() => {
    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8, maxWidth: '280px' });
    const onMove = (e: maplibregl.MapLayerMouseEvent) => {
      const props = e.features?.[0]?.properties as P | undefined;
      const tip = props && handlers.current.tooltip?.(props);
      if (!tip) return;
      map.getCanvas().style.cursor = handlers.current.onSelect ? 'pointer' : '';
      popup.setLngLat(e.lngLat).setText(tip).addTo(map);
    };
    const onLeave = () => {
      map.getCanvas().style.cursor = '';
      popup.remove();
    };
    const onClick = (e: maplibregl.MapLayerMouseEvent) => {
      // Facility points on top take precedence.
      const top = map.queryRenderedFeatures(e.point).find((f) => f.layer.id.startsWith('facility-'));
      if (top) return;
      const props = e.features?.[0]?.properties as P | undefined;
      if (props) handlers.current.onSelect?.(props);
    };
    // Hidden layers fire nothing, so the flat and the raised layer can share the handlers.
    for (const layer of [fillId, extrusionId]) {
      map.on('mousemove', layer, onMove);
      map.on('mouseleave', layer, onLeave);
      map.on('click', layer, onClick);
    }
    return () => {
      for (const layer of [fillId, extrusionId]) {
        map.off('mousemove', layer, onMove);
        map.off('mouseleave', layer, onLeave);
        map.off('click', layer, onClick);
      }
      popup.remove();
    };
  }, [map, fillId, extrusionId]);

  return null;
}
