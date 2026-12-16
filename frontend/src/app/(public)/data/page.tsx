import type { Metadata } from 'next';
import { DataView } from '@/features/public/data-view';
import { publicPage } from '@/lib/site';

export const metadata: Metadata = publicPage('/data');

export default function DataPage() {
  return <DataView />;
}
