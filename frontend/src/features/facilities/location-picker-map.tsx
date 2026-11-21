'use client';

import { FlyTo, PickPoint, PointMarker } from '@/components/map/map-helpers';
import { MapView } from '@/components/map/map-view';
import { PH_VIEW } from '@/lib/config';
import { SERIES } from '@/lib/palette';

/** Small map: click to set a facility's location. */
export default function LocationPickerMap({
  point,
  onPick,
}: {
  point: { lon: number; lat: number } | null;
  onPick: (p: { lon: number; lat: number }) => void;
}) {
  return (
    <MapView
      center={point ? [point.lon, point.lat] : PH_VIEW.center}
      zoom={point ? 15 : PH_VIEW.zoom}
      className="h-64 w-full rounded-md border border-stone-200"
    >
      <PointMarker id="picked-location" point={point} color={SERIES[0]} />
      <PickPoint enabled onPick={onPick} />
      <FlyTo target={point ? { ...point, zoom: 15 } : null} />
    </MapView>
  );
}
