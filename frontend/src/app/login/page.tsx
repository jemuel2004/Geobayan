import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoadingBlock } from '@/components/ui/feedback';
import { LoginView } from '@/features/auth/login-view';

export const metadata: Metadata = { title: 'Sign in' };

export default function LoginPage() {
  return (
    <Suspense fallback={<LoadingBlock className="min-h-dvh" />}>
      <LoginView />
    </Suspense>
  );
}
