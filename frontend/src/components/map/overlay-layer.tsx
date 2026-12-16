'use client';

import type * as maplibregl from 'maplibre-gl';
import { useEffect } from 'react';
import type { FeatureCollection } from '@/lib/types';
import { AREAS, safeRemove, useMap } from './map-view';
import { useMapColors } from './use-map-colors';

/** Translucent polygons (e.g. service areas) drawn above areas and below facilities. */
export function OverlayLayer({
  id,
  data,
  color: paletteColor,
  visible = true,
}: {
  id: string;
  data: FeatureCollection | null | undefined;
  color: string;
  visible?: boolean;
}) {
  const map = useMap();
  const source = `${id}-src`;
  const color = useMapColors()(paletteColor);

  useEffect(() => {
    map.addSource(source, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    // A thin outline with a wash so light that the colors of the areas under it still match their legend.
    map.addLayer({ id: `${id}-fill`, type: 'fill', source, paint: { 'fill-opacity': 0.06 } }, AREAS);
    map.addLayer({ id: `${id}-line`, type: 'line', source, paint: { 'line-width': 1.5 } }, AREAS);
    return () => safeRemove(map, [`${id}-line`, `${id}-fill`], source);
  }, [map, id, source]);

  useEffect(() => {
    if (!map.getLayer(`${id}-fill`)) return;
    map.setPaintProperty(`${id}-fill`, 'fill-color', color);
    map.setPaintProperty(`${id}-line`, 'line-color', color);
  }, [map, id, color]);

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
