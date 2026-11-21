'use client';

import type * as maplibregl from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { INK } from '@/lib/palette';
import { safeRemove, useMap } from './map-view';

/** Flies to a point whenever the target changes. */
export function FlyTo({ target }: { target: { lon: number; lat: number; zoom?: number; key?: string | number } | null }) {
  const map = useMap();
  const key = target ? `${target.lon},${target.lat},${target.zoom ?? ''},${target.key ?? ''}` : '';
  useEffect(() => {
    if (!target) return;
    map.flyTo({ center: [target.lon, target.lat], zoom: Math.max(map.getZoom(), target.zoom ?? 14), duration: 900 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);
  return null;
}

/** A single highlighted point (e.g. the origin of a "nearest facility" search). */
export function PointMarker({ id, point, color = INK.primary }: { id: string; point: { lon: number; lat: number } | null; color?: string }) {
  const map = useMap();
  const source = `${id}-src`;
  useEffect(() => {
    map.addSource(source, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id,
      type: 'circle',
      source,
      paint: { 'circle-radius': 7, 'circle-color': color, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 },
    });
    return () => safeRemove(map, [id], source);
  }, [map, id, source, color]);
  useEffect(() => {
    const src = map.getSource(source) as maplibregl.GeoJSONSource | undefined;
    src?.setData({
      type: 'FeatureCollection',
      features: point ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [point.lon, point.lat] } }] : [],
    });
  }, [map, source, point]);
  return null;
}

/** Calls onPick with the clicked coordinate while enabled (crosshair cursor). */
export function PickPoint({ enabled, onPick }: { enabled: boolean; onPick: (p: { lon: number; lat: number }) => void }) {
  const map = useMap();
  const cb = useRef(onPick);
  cb.current = onPick;
  useEffect(() => {
    if (!enabled) return;
    const canvas = map.getCanvas();
    canvas.style.cursor = 'crosshair';
    const handler = (e: maplibregl.MapMouseEvent) => cb.current({ lon: e.lngLat.lng, lat: e.lngLat.lat });
    map.on('click', handler);
    return () => {
      canvas.style.cursor = '';
      map.off('click', handler);
    };
  }, [map, enabled]);
  return null;
}
