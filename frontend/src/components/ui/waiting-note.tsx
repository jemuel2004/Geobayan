'use client';

import { LoaderCircle } from 'lucide-react';
import { useWaiting } from '@/lib/waiting';

/** Says why the page is not complete yet, once that takes unusually long. */
export function WaitingNote() {
  const waiting = useWaiting();
  return (
    <div role="status" className="no-print pointer-events-none fixed inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-[90] flex justify-center">
      {waiting ? (
        <p className="gb-toast flex max-w-md items-start gap-2.5 rounded-xl bg-surface px-4 py-3 text-sm leading-relaxed text-stone-700 shadow-lift ring-1 ring-stone-200">
          <LoaderCircle className="mt-[3px] size-4 shrink-0 animate-spin text-stone-500" aria-hidden />
          <span>
            <span className="font-semibold text-ink">Still loading.</span> After a quiet while the server needs up to a minute to start.
          </span>
        </p>
      ) : null}
    </div>
  );
}
