'use client';

import { useEffect, useState, type ReactNode } from 'react';

/** Seconds as m:ss. */
function clock(s: number): string {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Waiting state of a spatial analysis: what is being computed, the time it has taken so far and, once it runs long,
 * how to get a faster answer. Screen readers hear the title once (polite), not every tick of the clock.
 */
export function AnalysisProgress({
  title,
  detail,
  slowHint,
  slowAfter = 12,
}: {
  title: string;
  detail?: ReactNode;
  slowHint?: ReactNode;
  slowAfter?: number;
}) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const id = window.setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="rounded-2xl border border-sand-200 bg-surface p-5 animate-fade-in sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div role="status" aria-live="polite" className="min-w-0">
          <p className="font-medium text-ink">{title}</p>
          {detail ? <p className="mt-1 text-sm text-stone-600">{detail}</p> : null}
        </div>
        <span className="tabular shrink-0 rounded-md bg-sand-100 px-2 py-0.5 text-sm text-stone-600" aria-hidden>
          {clock(seconds)}
        </span>
      </div>
      <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-sand-100" aria-hidden>
        <div className="h-full w-1/3 rounded-full bg-brand-500 animate-progress" />
      </div>
      {slowHint && seconds >= slowAfter ? <p className="mt-3 text-sm text-stone-600 animate-fade-in">{slowHint}</p> : null}
    </div>
  );
}
