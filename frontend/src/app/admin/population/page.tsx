import type { Metadata } from 'next';
import { PopulationView } from '@/features/analysis/population-view';

export const metadata: Metadata = { title: 'Population analysis' };

export default function PopulationPage() {
  return <PopulationView />;
}
