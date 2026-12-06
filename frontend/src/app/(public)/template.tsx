import type { ReactNode } from 'react';
import { PageTransition } from '@/components/motion/page-transition';

/**
 * Wraps every public page in its page transition. In a template, not the layout: React animates only content whose
 * <ViewTransition> has no DOM element above it in what changes, and here the page is all that changes.
 */
export default function PublicTemplate({ children }: { children: ReactNode }) {
  return <PageTransition>{children}</PageTransition>;
}
