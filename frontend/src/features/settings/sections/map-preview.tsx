'use client';

import { useEffect, useRef } from 'react';
import { MapView, useMap } from '@/components/map/map-view';
import type { BasemapId } from '@/lib/basemaps';

export interface MapViewValue {
  center: [number, number];
  zoom: number;
}

/** Moves to `view` whenever it changes (exact zoom, unlike FlyTo) and reports where the user pans. */
function ViewSync({ view, onMove }: { view: MapViewValue; onMove: (v: MapViewValue) => void }) {
  const map = useMap();
  const report = useRef(onMove);
  report.current = onMove;
  const key = `${view.center[0]},${view.center[1]},${view.zoom}`;

  useEffect(() => {
    map.easeTo({ center: view.center, zoom: view.zoom, duration: 600 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);

  useEffect(() => {
    const onEnd = () => {
      const c = map.getCenter();
      report.current({ center: [Number(c.lng.toFixed(4)), Number(c.lat.toFixed(4))], zoom: Number(map.getZoom().toFixed(1)) });
    };
    map.on('moveend', onEnd);
    return () => {
      map.off('moveend', onEnd);
    };
  }, [map]);
  return null;
}

/** Live preview of the default basemap and starting view (Settings > Map). */
export default function MapPreview({ basemap, view, onMove }: { basemap: BasemapId; view: MapViewValue; onMove: (v: MapViewValue) => void }) {
  return (
    <MapView center={view.center} zoom={view.zoom} basemap={basemap} basemapControl={false} className="h-80 w-full rounded-2xl ring-1 ring-stone-200">
      <ViewSync view={view} onMove={onMove} />
    </MapView>
  );
}
