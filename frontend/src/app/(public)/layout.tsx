import type { ReactNode } from 'react';
import { PublicFooter, PublicHeader } from '@/components/layout/public-header';
import { LayoutTransition } from '@/components/motion/page-transition';
import { SkipLink } from '@/components/ui/skip-link';

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    // The portal fades in as a whole when arriving from the admin portal or the sign-in page; page changes inside it
    // animate in template.tsx.
    <LayoutTransition>
      <div className="flex min-h-dvh flex-col overflow-x-clip">
        <SkipLink />
        <PublicHeader />
        <main id="content" tabIndex={-1} className="flex-1 outline-none">
          {children}
        </main>
        <PublicFooter />
      </div>
    </LayoutTransition>
  );
}
