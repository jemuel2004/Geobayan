import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoadingBlock } from '@/components/ui/feedback';
import { FacilitiesView } from '@/features/facilities/facilities-view';

export const metadata: Metadata = { title: 'Facilities' };

export default function FacilitiesPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <FacilitiesView />
    </Suspense>
  );
}
