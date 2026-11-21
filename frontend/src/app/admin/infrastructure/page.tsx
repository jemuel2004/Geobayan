import type { Metadata } from 'next';
import { InfrastructureView } from '@/features/analysis/infrastructure-view';

export const metadata: Metadata = { title: 'Infrastructure analytics' };

export default function InfrastructurePage() {
  return <InfrastructureView />;
}
