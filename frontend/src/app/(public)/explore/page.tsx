import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ExploreGround, ExploreWaiting } from '@/features/public/explore-frame';
import { ExploreView } from '@/features/public/explore-view';
import { publicPage } from '@/lib/site';

export const metadata: Metadata = publicPage('/explore');

export default function ExplorePage() {
  return (
    <ExploreGround>
      <Suspense fallback={<ExploreWaiting />}>
        <ExploreView />
      </Suspense>
    </ExploreGround>
  );
}
