import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoadingBlock } from '@/components/ui/feedback';
import { ExploreView } from '@/features/public/explore-view';

export const metadata: Metadata = { title: 'Explore map' };

export default function ExplorePage() {
  return (
    <Suspense fallback={<LoadingBlock label="Loading map…" className="h-dvh" />}>
      <ExploreView />
    </Suspense>
  );
}
