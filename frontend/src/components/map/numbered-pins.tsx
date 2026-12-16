'use client';

import * as maplibregl from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { LABEL_FONT } from '@/lib/map-style';
import { safeRemove, useMap } from './map-view';
import { useMapColors } from './use-map-colors';

export interface Place {
  lat: number;
  lon: number;
}

const LINES = 'nearest-lines';
const ROOM = 'nearest-room';

/**
 * A starting point and the places nearest to it: numbered pins, joined to the start by dotted straight lines. The list
 * beside the map has the same numbers and everything a keyboard or a screen reader needs.
 */
export function NumberedPins({ origin, places, active = null, onSelect }: { origin: Place; places: Place[]; /** Index of the chosen place. */ active?: number | null; onSelect?: (index: number) => void }) {
  const map = useMap();
  const color = useMapColors();
  const select = useRef(onSelect);
  select.current = onSelect;
  const pins = useRef<HTMLElement[]>([]);

  useEffect(() => {
    map.addSource(LINES, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: LINES, type: 'line', source: LINES, layout: { 'line-cap': 'round' }, paint: { 'line-width': 2, 'line-dasharray': [0.2, 2.2] } });
    // Invisible letters where the pins stand: the names of the map keep clear of them.
    map.addLayer({
      id: ROOM,
      type: 'symbol',
      source: LINES,
      filter: ['==', ['geometry-type'], 'Point'],
      layout: { 'text-field': 'OOO', 'text-font': LABEL_FONT, 'text-size': 34, 'text-offset': [0, -0.9], 'text-allow-overlap': true },
      paint: { 'text-opacity': 0 },
    });
    return () => safeRemove(map, [ROOM, LINES], LINES);
  }, [map]);
  useEffect(() => {
    if (map.getLayer(LINES)) map.setPaintProperty(LINES, 'line-color', color('var(--text-color-ink)'));
  }, [map, color]);

  useEffect(() => {
    const from = [origin.lon, origin.lat];
    (map.getSource(LINES) as maplibregl.GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection',
      features: places.flatMap((p) => [
        { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [from, [p.lon, p.lat]] } },
        { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } },
      ]),
    });
    const start = document.createElement('div');
    start.className = 'size-5 rounded-full border-4 border-surface bg-ink shadow-soft ring-1 ring-ink/30';
    start.setAttribute('aria-hidden', 'true');
    const markers = [new maplibregl.Marker({ element: start }).setLngLat([origin.lon, origin.lat]).addTo(map)];
    pins.current = [];
    // The nearest is added last, so it stands in front.
    for (let i = places.length - 1; i >= 0; i -= 1) {
      const pin = document.createElement('div');
      pin.className = 'gb-pin';
      pin.setAttribute('aria-hidden', 'true');
      pin.append(Object.assign(document.createElement('span'), { textContent: String(i + 1) }));
      if (onSelect) {
        pin.style.cursor = 'pointer';
        // The click is the pin's alone, not also one on the map behind it.
        pin.addEventListener('click', (e) => {
          e.stopPropagation();
          select.current?.(i);
        });
      }
      pins.current[i] = pin;
      markers.push(new maplibregl.Marker({ element: pin, anchor: 'bottom' }).setLngLat([places[i]!.lon, places[i]!.lat]).addTo(map));
    }
    return () => markers.forEach((m) => m.remove());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only whether the pins can be clicked matters here
  }, [map, origin, places, Boolean(onSelect)]);

  useEffect(() => pins.current.forEach((pin, i) => pin.toggleAttribute('data-active', i === active)), [active, places]);
  return null;
}
