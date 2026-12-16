'use client';

import { RotateCw } from 'lucide-react';
import { useEffect } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';

/** What a page shows when it broke while it was being drawn. The menus around it keep working. */
export function PageError({ error, retry, home }: { error: unknown; retry: () => void; home: string }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div role="alert" className="mx-auto flex min-h-[70svh] w-full max-w-7xl flex-col items-start justify-center px-4 py-24 sm:px-6">
      <h1 className="max-w-xl text-balance text-[min(9.4vw,48px)] font-semibold leading-[1.06] tracking-[-0.03em] text-ink">This page stopped working</h1>
      <p className="mt-4 max-w-md text-[17px] leading-relaxed text-stone-600">Something went wrong while drawing it. Trying again usually helps.</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Button size="lg" icon={<RotateCw className="size-4" />} onClick={() => retry()}>
          Try again
        </Button>
        <ButtonLink href={home} size="lg" variant="secondary">
          Back home
        </ButtonLink>
      </div>
    </div>
  );
}
