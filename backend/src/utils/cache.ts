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

export async function cached<T>(key: string, ttlMs: number, compute: () => Promise<T>): Promise<T> {
  const fullKey = `${dataVersion}:${key}`;
  const hit = store.get(fullKey);
  if (hit && hit.expires > Date.now()) return hit.value as T;
  const running = inflight.get(fullKey);
  if (running) return running as Promise<T>;

  const promise = compute()
    .then((value) => {
      if (store.size >= MAX_ENTRIES) {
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
