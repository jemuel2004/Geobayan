import type { Metadata } from 'next';
import { DataView } from '@/features/public/data-view';

export const metadata: Metadata = { title: 'Open data' };

export default function DataPage() {
  return <DataView />;
}
