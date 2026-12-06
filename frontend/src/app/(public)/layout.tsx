import type { ReactNode } from 'react';
import { PublicFooter, PublicHeader } from '@/components/layout/public-header';
import { LayoutTransition } from '@/components/motion/page-transition';

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    // The portal fades in as a whole when arriving from the admin portal or the sign-in page; page changes inside it
    // animate in template.tsx.
    <LayoutTransition>
      <div className="flex min-h-dvh flex-col overflow-x-clip">
        <PublicHeader />
        <main className="flex-1">{children}</main>
        <PublicFooter />
      </div>
    </LayoutTransition>
  );
}
