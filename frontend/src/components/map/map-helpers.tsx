'use client';

import * as maplibregl from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { INK } from '@/lib/palette';
import { FLIGHT } from './camera';
import { safeRemove, useMap } from './map-view';
import { useMapColors } from './use-map-colors';

/**
 * Flies to a point whenever the target changes. The flight's length follows the distance (a short hop is quick, a
 * trip across the country zooms out and back in calmly); with "reduce motion" on, MapLibre jumps instead.
 */
export function FlyTo({ target }: { target: { lon: number; lat: number; zoom?: number; key?: string | number } | null }) {
  const map = useMap();
  const key = target ? `${target.lon},${target.lat},${target.zoom ?? ''},${target.key ?? ''}` : '';
  useEffect(() => {
    if (!target) return;
    map.flyTo({ center: [target.lon, target.lat], zoom: Math.max(map.getZoom(), target.zoom ?? 14), ...FLIGHT });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);
  return null;
}

/** A pulsing ring on the selected facility, so the eye finds it after the camera moves. */
export function SelectedMarker({ point }: { point: { lon: number; lat: number } | null }) {
  const map = useMap();
  const marker = useRef<maplibregl.Marker | null>(null);
  useEffect(() => {
    const el = document.createElement('div');
    el.className = 'gb-selected-marker';
    el.setAttribute('aria-hidden', 'true');
    marker.current = new maplibregl.Marker({ element: el });
    return () => {
      marker.current?.remove();
      marker.current = null;
    };
  }, [map]);
  const lon = point?.lon;
  const lat = point?.lat;
  useEffect(() => {
    const m = marker.current;
    if (!m) return;
    if (lon === undefined || lat === undefined) m.remove();
    else m.setLngLat([lon, lat]).addTo(map);
  }, [map, lon, lat]);
  return null;
}

/** A single highlighted point (e.g. the origin of a "nearest facility" search). */
export function PointMarker({ id, point, color = INK.primary }: { id: string; point: { lon: number; lat: number } | null; color?: string }) {
  const map = useMap();
  const read = useMapColors();
  const source = `${id}-src`;
  useEffect(() => {
    map.addSource(source, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id,
      type: 'circle',
      source,
      paint: { 'circle-radius': 7, 'circle-stroke-width': 3 },
    });
    return () => safeRemove(map, [id], source);
  }, [map, id, source]);
  useEffect(() => {
    if (!map.getLayer(id)) return;
    map.setPaintProperty(id, 'circle-color', read(color));
    map.setPaintProperty(id, 'circle-stroke-color', read('var(--color-surface)'));
  }, [map, id, read, color]);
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
