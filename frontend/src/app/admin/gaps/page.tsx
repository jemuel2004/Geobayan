import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoadingBlock } from '@/components/ui/feedback';
import { GapsView } from '@/features/analysis/gaps-view';

export const metadata: Metadata = { title: 'Gap analysis' };

export default function GapsPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <GapsView />
    </Suspense>
  );
}
