'use client';

import { useEffect, useState, type RefObject } from 'react';
import { useApi } from './api';
import type { Category, Group, PublicConfig } from './types';

/** Public portal settings, capabilities (vector tiles) and data version. */
export function usePublicConfig() {
  return useApi<{ data: PublicConfig }>('/public/config', { revalidateOnFocus: false, dedupingInterval: 60_000 });
}

/** Facility taxonomy. Public pages use the public endpoint (no auth needed). */
export function useCategories(publicOnly = false) {
  const { data, ...rest } = useApi<{ data: Category[]; groups: Group[] }>(publicOnly ? '/public/categories' : '/categories', {
    dedupingInterval: 60_000,
  });
  return { categories: data?.data ?? [], groups: data?.groups ?? [], ...rest };
}

/** Whether a CSS media query matches (false on the server and before mounting). */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setMatches(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [query]);
  return matches;
}

/** Whether an element has been within `margin` of the screen: what is far down the page can wait until then. */
export function useCameNear(ref: RefObject<Element | null>, margin = '400px'): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    const sight = new IntersectionObserver(([entry]) => entry.isIntersecting && setNear(true), { rootMargin: margin });
    sight.observe(el);
    return () => sight.disconnect();
  }, [ref, margin, near]);
  return near;
}

export function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

export function settingValue<T>(config: PublicConfig | undefined, key: string, fallback: T): T {
  const v = config?.settings?.[key];
  return v === undefined || v === null ? fallback : (v as T);
}
