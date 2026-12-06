import type { ReactNode } from 'react';
import { AdminPageTransition } from '@/components/layout/admin-shell';

/** Wraps every admin page in its page transition (see AdminPageTransition). */
export default function AdminTemplate({ children }: { children: ReactNode }) {
  return <AdminPageTransition>{children}</AdminPageTransition>;
}
