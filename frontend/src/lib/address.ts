/**
 * Changes the query of the page's address without loading anything anew; Next.js passes it on to useSearchParams. What
 * a page shows can so be shared as a link, and Back returns to what was open before. null takes a value away.
 */
export function changeAddress(change: Record<string, string | null | undefined>, replace = false): void {
  const next = new URLSearchParams(window.location.search);
  for (const [key, value] of Object.entries(change)) {
    if (value) next.set(key, value);
    else next.delete(key);
  }
  const query = next.toString().replaceAll('%2C', ',');
  const url = `${window.location.pathname}${query ? `?${query}` : ''}`;
  if (url !== window.location.pathname + window.location.search) window.history[replace ? 'replaceState' : 'pushState'](null, '', url);
}
