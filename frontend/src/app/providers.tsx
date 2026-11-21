'use client';

import type { ReactNode } from 'react';
import { BrandFavicon } from '@/components/layout/brand-favicon';
import { ToastProvider } from '@/components/ui/toast';
import { AuthProvider } from '@/lib/auth';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrandFavicon />
        {children}
      </ToastProvider>
    </AuthProvider>
  );
}
