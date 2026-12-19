// Tiny in-memory request cache for paginated reads.
// - Revisiting a page you've already seen is instant (served from memory).
// - Concurrent calls for the same key share one in-flight request.
// - `prefetch` warms the next page in the background so "Next" feels instant.
// Entries expire after TTL_MS so data doesn't go stale for long.

const TTL_MS = 30_000;
const MAX_ENTRIES = 100;

interface Entry {
  promise: Promise<unknown>;
  at: number;
}

const store = new Map<string, Entry>();

export function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.promise as Promise<T>;

  const promise = load();
  store.set(key, { promise, at: Date.now() });
  // Failed requests shouldn't be cached — let the next call retry.
  promise.catch(() => {
    if (store.get(key)?.promise === promise) store.delete(key);
  });

  if (store.size > MAX_ENTRIES) {
    const oldest = store.keys().next().value;
    if (oldest !== undefined) store.delete(oldest);
  }
  return promise;
}

export function prefetch<T>(key: string, load: () => Promise<T>): void {
  // Wait for the browser to be idle so prefetching never competes with the
  // request the user is actually waiting on.
  const run = () => cached(key, load).catch(() => {});
  if ("requestIdleCallback" in window) window.requestIdleCallback(run, { timeout: 1500 });
  else setTimeout(run, 200);
}

// Forget every entry whose key starts with `prefix`, so the next read is live.
export function invalidate(prefix: string): void {
  for (const key of store.keys()) if (key.startsWith(prefix)) store.delete(key);
}

export function isCached(key: string): boolean {
  const hit = store.get(key);
  return !!hit && Date.now() - hit.at < TTL_MS;
}
