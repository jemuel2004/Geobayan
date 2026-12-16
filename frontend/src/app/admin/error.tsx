'use client';

import { PageError } from '@/components/ui/page-error';

export default function Error(props: { error: unknown; retry: () => void }) {
  return <PageError {...props} home="/admin" />;
}
