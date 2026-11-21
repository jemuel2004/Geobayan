'use client';

import * as maplibregl from 'maplibre-gl';
import { useEffect, useMemo, useRef } from 'react';
import { NO_DATA } from '@/lib/palette';
import type { FeatureCollection } from '@/lib/types';
import { bboxOf, firstFacilityLayer, safeRemove, useBasemap, useMap, type BBox } from './map-view';

export interface ChoroplethLayerProps<P extends { psgc_code: string }> {
  id: string;
  data: FeatureCollection<P> | null | undefined;
  /** Fill color for an area (null = no data). Memoize it (useCallback). */
  fillFor: (props: P) => string | null;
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
  const lineId = `${id}-line`;
  const selectedId = `${id}-selected`;

  const prepared = useMemo(() => {
    if (!data) return null;
    return {
      type: 'FeatureCollection' as const,
      features: data.features.map((f) => ({ ...f, properties: { ...f.properties, _fill: fillFor(f.properties) ?? NO_DATA } })),
    };
  }, [data, fillFor]);

  useEffect(() => {
    map.addSource(source, { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, promoteId: 'psgc_code' });
    const before = firstFacilityLayer(map);
    map.addLayer(
      { id: fillId, type: 'fill', source, paint: { 'fill-color': ['get', '_fill'], 'fill-opacity': fillOpacity } },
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
    return () => safeRemove(map, [selectedId, lineId, fillId], source);
  }, [map, source, fillId, lineId, selectedId, fillOpacity]);

  // Over satellite photos the shading is lighter so the ground stays visible.
  const basemap = useBasemap();
  useEffect(() => {
    if (map.getLayer(fillId)) map.setPaintProperty(fillId, 'fill-opacity', basemap.imagery ? fillOpacity * 0.65 : fillOpacity);
  }, [map, fillId, fillOpacity, basemap]);

  useEffect(() => {
    const src = map.getSource(source) as maplibregl.GeoJSONSource | undefined;
    src?.setData((prepared ?? { type: 'FeatureCollection', features: [] }) as unknown as GeoJSON.FeatureCollection);
  }, [map, source, prepared]);

  useEffect(() => {
    if (!fit || !data?.features.length) return;
    const bbox = bboxOf(data);
    if (bbox) map.fitBounds(bbox, { padding: 40, duration: 600, maxZoom: 14 });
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
    map.on('mousemove', fillId, onMove);
    map.on('mouseleave', fillId, onLeave);
    map.on('click', fillId, onClick);
    return () => {
      map.off('mousemove', fillId, onMove);
      map.off('mouseleave', fillId, onLeave);
      map.off('click', fillId, onClick);
      popup.remove();
    };
  }, [map, fillId]);

  return null;
}
