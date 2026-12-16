import type { Metadata } from 'next';
import { StatisticsView } from '@/features/public/statistics-view';
import { publicPage } from '@/lib/site';

export const metadata: Metadata = publicPage('/statistics');

export default function StatisticsPage() {
  return <StatisticsView />;
}
