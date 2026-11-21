'use client';

import type * as maplibregl from 'maplibre-gl';
import { useEffect } from 'react';
import type { FeatureCollection } from '@/lib/types';
import { firstFacilityLayer, safeRemove, useMap } from './map-view';

/** Translucent polygons (e.g. service areas) drawn above areas and below facilities. */
export function OverlayLayer({
  id,
  data,
  color,
  visible = true,
}: {
  id: string;
  data: FeatureCollection | null | undefined;
  color: string;
  visible?: boolean;
}) {
  const map = useMap();
  const source = `${id}-src`;

  useEffect(() => {
    map.addSource(source, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    const before = firstFacilityLayer(map);
    // Area wash at ~10% opacity with a thin outline (never a saturated block).
    map.addLayer({ id: `${id}-fill`, type: 'fill', source, paint: { 'fill-color': color, 'fill-opacity': 0.12 } }, before);
    map.addLayer({ id: `${id}-line`, type: 'line', source, paint: { 'line-color': color, 'line-width': 1.5 } }, before);
    return () => safeRemove(map, [`${id}-line`, `${id}-fill`], source);
  }, [map, id, source, color]);

  useEffect(() => {
    const src = map.getSource(source) as maplibregl.GeoJSONSource | undefined;
    src?.setData((data ?? { type: 'FeatureCollection', features: [] }) as unknown as GeoJSON.FeatureCollection);
  }, [map, source, data]);

  useEffect(() => {
    for (const l of [`${id}-fill`, `${id}-line`]) {
      if (map.getLayer(l)) map.setLayoutProperty(l, 'visibility', visible ? 'visible' : 'none');
    }
  }, [map, id, visible]);

  return null;
}
