'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import * as maplibregl from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { configureWorker } from '@/components/map/map-view';
import { basemapById } from '@/lib/basemaps';

export interface PreviewPoint {
  lat: number;
  lng: number;
  color: string;
}

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/**
 * A still map for the home page: the starting point, the nearest services and straight lines to them, on the quiet
 * "Light" basemap. Not interactive, so it never traps a scrolling finger on a phone; the full map is one click away.
 */
export function NearestMap({ origin, points, className }: { origin: { lat: number; lng: number; name: string }; points: PreviewPoint[]; className?: string }) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);

  useEffect(() => {
    if (!container.current) return;
    configureWorker();
    const light = basemapById('light');
    const map = new maplibregl.Map({
      container: container.current,
      interactive: false,
      attributionControl: { compact: true },
      center: [origin.lng, origin.lat],
      zoom: 15,
      style: {
        version: 8,
        sources: {
          base: { type: 'raster', ...light.raster! },
          reference: { type: 'raster', ...(light.overlays?.[0] ?? light.raster!) },
          lines: { type: 'geojson', data: EMPTY },
          points: { type: 'geojson', data: EMPTY },
        },
        layers: [
          { id: 'background', type: 'background', paint: { 'background-color': light.background ?? '#efefef' } },
          { id: 'base', type: 'raster', source: 'base' },
          { id: 'reference', type: 'raster', source: 'reference' },
          { id: 'lines', type: 'line', source: 'lines', paint: { 'line-color': ['get', 'color'], 'line-width': 1.6, 'line-dasharray': [2, 2], 'line-opacity': 0.8 } },
          { id: 'points-ring', type: 'circle', source: 'points', paint: { 'circle-radius': 8, 'circle-color': '#ffffff' } },
          { id: 'points', type: 'circle', source: 'points', paint: { 'circle-radius': 5.5, 'circle-color': ['get', 'color'] } },
        ],
      },
    });
    const el = document.createElement('div');
    el.className = 'size-4 rounded-full border-[3px] border-white bg-ink shadow-[0_0_0_4px_rgb(16_42_48/0.18)]';
    el.setAttribute('aria-hidden', 'true');
    new maplibregl.Marker({ element: el }).setLngLat([origin.lng, origin.lat]).addTo(map);
    // The credits stay folded behind their "i" button: unfolded they would cover the lower half of this small map.
    const fold = () => container.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
    map.once('load', fold);
    map.once('idle', fold);
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [origin.lat, origin.lng]);

  // Draw the services and frame them all once they arrive.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !points.length) return;
    const draw = () => {
      const from = [origin.lng, origin.lat];
      (map.getSource('points') as maplibregl.GeoJSONSource).setData({
        type: 'FeatureCollection',
        features: points.map((p) => ({ type: 'Feature', properties: { color: p.color }, geometry: { type: 'Point', coordinates: [p.lng, p.lat] } })),
      });
      (map.getSource('lines') as maplibregl.GeoJSONSource).setData({
        type: 'FeatureCollection',
        features: points.map((p) => ({ type: 'Feature', properties: { color: p.color }, geometry: { type: 'LineString', coordinates: [from, [p.lng, p.lat]] } })),
      });
      const bounds = new maplibregl.LngLatBounds(from as [number, number], from as [number, number]);
      for (const p of points) bounds.extend([p.lng, p.lat]);
      map.fitBounds(bounds, { padding: 36, maxZoom: 16, duration: 0 });
    };
    if (map.isStyleLoaded()) draw();
    else map.once('load', draw);
  }, [points, origin.lat, origin.lng]);

  return <div ref={container} className={className} role="img" aria-label={`Map of the services nearest to ${origin.name}`} />;
}
