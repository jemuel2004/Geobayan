import type { ReactNode } from 'react';
import { ScrollProgress } from '@/components/decor/scroll-progress';
import { PublicFooter, PublicHeader } from '@/components/layout/public-header';

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <ScrollProgress />
      <PublicHeader />
      <main className="flex-1">{children}</main>
      <PublicFooter />
    </div>
  );
}
