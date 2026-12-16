'use client';

import { useMemo } from 'react';
import type { BBox } from '@/components/map/camera';
import { MapView } from '@/components/map/map-view';
import { NumberedPins, type Place } from '@/components/map/numbered-pins';

/** A tilted map of one place and its nearest services, with straight lines to them. It is a picture: the list beside it has the names. */
export function NearestMap({ origin, places, className }: { origin: Place; places: Place[]; className?: string }) {
  const bounds = useMemo<BBox | null>(() => {
    if (!places.length) return null;
    const lons = [origin.lon, ...places.map((p) => p.lon)];
    const lats = [origin.lat, ...places.map((p) => p.lat)];
    return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
  }, [origin, places]);
  const center = useMemo<[number, number]>(() => [origin.lon, origin.lat], [origin]);
  return (
    <MapView still threeD start3D basemap="streets" center={center} zoom={14.5} fitBounds={bounds} className={className}>
      <NumberedPins origin={origin} places={places} />
    </MapView>
  );
}
