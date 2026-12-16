'use client';

import type { ReactNode } from 'react';
import { BrandFavicon } from '@/components/layout/brand-favicon';
import { ToastProvider } from '@/components/ui/toast';
import { WaitingNote } from '@/components/ui/waiting-note';
import { AuthProvider } from '@/lib/auth';
import { ThemeSync } from '@/lib/theme';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <ToastProvider>
        <ThemeSync />
        <BrandFavicon />
        {children}
        <WaitingNote />
      </ToastProvider>
    </AuthProvider>
  );
}
