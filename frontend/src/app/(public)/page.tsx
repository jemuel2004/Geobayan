import type { Metadata } from 'next';
import { HomeView } from '@/features/public/home-view';
import { publicPage } from '@/lib/site';

export const metadata: Metadata = publicPage('/');

export default function HomePage() {
  return <HomeView />;
}
