import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoadingBlock } from '@/components/ui/feedback';
import { GisMapView } from '@/features/map/gis-map-view';

export const metadata: Metadata = { title: 'GIS map' };

export default function GisMapPage() {
  return (
    <Suspense fallback={<LoadingBlock label="Loading map…" className="h-full" />}>
      <GisMapView />
    </Suspense>
  );
}
