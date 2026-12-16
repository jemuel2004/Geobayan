/**
 * Tiny in-process cache for expensive spatial analyses. Every data mutation
 * (import, edit, delete, publish) calls bumpDataVersion(), which makes all
 * previously cached results unreachable. For multi-instance deployments swap
 * this for Redis; the interface stays the same.
 */
let dataVersion = 1;
const store = new Map<string, { expires: number; value: unknown }>();
/** Computations in progress: a second identical request waits for the first instead of starting the same work. */
const inflight = new Map<string, Promise<unknown>>();
const MAX_ENTRIES = 500;

export function bumpDataVersion(): void {
  dataVersion += 1;
  store.clear();
}

export function currentDataVersion(): number {
  return dataVersion;
}

/**
 * The result of `compute`, kept for `ttlMs`. With `staleMs`, a result that expired less than that ago is still returned
 * at once while a fresh one is computed behind it, so no visitor waits for a routine refresh. The two can only differ
 * by changes made outside this API (the Python import pipeline): changes made through it clear the cache.
 */
export async function cached<T>(key: string, ttlMs: number, compute: () => Promise<T>, staleMs = 0): Promise<T> {
  const fullKey = `${dataVersion}:${key}`;
  const now = Date.now();
  const hit = store.get(fullKey);
  if (hit && hit.expires > now) return hit.value as T;
  const running = inflight.get(fullKey) as Promise<T> | undefined;
  const fresh = running ?? refresh(fullKey, ttlMs, compute);
  if (hit && hit.expires + staleMs > now) {
    // Answered from the expired copy; a failed refresh is tried again by the next request.
    fresh.catch((err) => console.error(`[cache] could not refresh ${key}`, err));
    return hit.value as T;
  }
  return fresh;
}

function refresh<T>(fullKey: string, ttlMs: number, compute: () => Promise<T>): Promise<T> {
  const promise = compute()
    .then((value) => {
      if (store.size >= MAX_ENTRIES && !store.has(fullKey)) {
        const oldest = store.keys().next().value;
        if (oldest !== undefined) store.delete(oldest);
      }
      store.set(fullKey, { expires: Date.now() + ttlMs, value });
      return value;
    })
    .finally(() => inflight.delete(fullKey));
  inflight.set(fullKey, promise);
  return promise;
}
