import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoadingBlock } from '@/components/ui/feedback';
import { AccessibilityView } from '@/features/analysis/accessibility-view';

export const metadata: Metadata = { title: 'Accessibility analysis' };

export default function AccessibilityPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <AccessibilityView />
    </Suspense>
  );
}
