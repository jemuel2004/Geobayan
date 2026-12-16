import { useSyncExternalStore } from 'react';

/**
 * Requests that take unusually long. A server on a free plan sleeps when nobody visits and needs up to a minute to start
 * again: the page then says so (components/ui/waiting-note.tsx) instead of only looking slow.
 */
const LONG_MS = 5000;
let long = 0;
const listeners = new Set<() => void>();

function count(by: number): void {
  long += by;
  listeners.forEach((changed) => changed());
}

/** One request begins. `now`: it will take long, that is known already. `end`: it is over. */
export function startWaiting(): { now: () => void; end: () => void } {
  let counted = false;
  const now = () => {
    if (!counted) count(1);
    counted = true;
  };
  const timer = setTimeout(now, LONG_MS);
  return {
    now,
    end: () => {
      clearTimeout(timer);
      if (counted) count(-1);
    },
  };
}

/** Whether anything takes unusually long right now. */
export function useWaiting(): boolean {
  return useSyncExternalStore(
    (changed) => {
      listeners.add(changed);
      return () => listeners.delete(changed);
    },
    () => long > 0,
    () => false,
  );
}
