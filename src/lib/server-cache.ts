// Lightweight server-side TTL cache & timing instrumentation for Samadhan Setu.
// IMPORTANT:
// - Never store citizen PII or per-user sensitive records in shared cache keys.
// - Always invalidate affected prefixes immediately after mutations.

interface CacheEntry {
  value: unknown;
  expiresAt: number;
}

const g = globalThis as typeof globalThis & {
  __samadhanCache?: Map<string, CacheEntry>;
};

function getStore(): Map<string, CacheEntry> {
  if (!g.__samadhanCache) {
    g.__samadhanCache = new Map<string, CacheEntry>();
  }
  return g.__samadhanCache;
}

export function setCached<T>(key: string, ttlMs: number, value: T): T {
  const store = getStore();
  store.set(key, { value, expiresAt: Date.now() + ttlMs });
  return value;
}

export function getCached<T>(key: string, ttlMs: number, loader: () => T): T {
  const store = getStore();
  const now = Date.now();
  const hit = store.get(key);
  if (hit && hit.expiresAt > now) {
    return hit.value as T;
  }

  const t0 = performance.now();
  const value = loader();
  const ms = Math.round((performance.now() - t0) * 10) / 10;
  if (ms >= 120) {
    console.info(`[perf] slow computation ${key} (${ms}ms)`);
  }

  store.set(key, { value, expiresAt: now + ttlMs });
  return value;
}

const gInflight = globalThis as typeof globalThis & {
  __samadhanCacheInflight?: Map<string, Promise<unknown>>;
};

export async function getCachedAsync<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>
): Promise<T> {
  const store = getStore();
  const now = Date.now();
  const hit = store.get(key);
  if (hit && hit.expiresAt > now) {
    return hit.value as T;
  }

  if (!gInflight.__samadhanCacheInflight) {
    gInflight.__samadhanCacheInflight = new Map<string, Promise<unknown>>();
  }
  const existing = gInflight.__samadhanCacheInflight.get(key);
  if (existing) {
    return existing as Promise<T>;
  }

  const t0 = performance.now();
  const promise = loader()
    .then((value) => {
      const ms = Math.round((performance.now() - t0) * 10) / 10;
      if (ms >= 120) {
        console.info(`[perf] slow computation ${key} (${ms}ms)`);
      }
      store.set(key, { value, expiresAt: Date.now() + ttlMs });
      return value;
    })
    .finally(() => {
      gInflight.__samadhanCacheInflight?.delete(key);
    });

  gInflight.__samadhanCacheInflight.set(key, promise);
  return promise;
}

export function measureSync<T>(label: string, fn: () => T): T {
  const t0 = performance.now();
  const res = fn();
  const ms = Math.round((performance.now() - t0) * 10) / 10;
  if (ms >= 120) {
    console.info(`[perf] ${label} (${ms}ms)`);
  }
  return res;
}

export function invalidateCache(prefixes: string[] = ["meta:", "admin:", "dept:"]) {
  const store = getStore();
  if (prefixes.length === 0) {
    store.clear();
    return;
  }
  for (const key of store.keys()) {
    if (prefixes.some((p) => key.startsWith(p))) {
      store.delete(key);
    }
  }
}

export function invalidateAllOperationalCaches() {
  invalidateCache([
    "meta:public_stats",
    "meta:public_latest",
    "meta:dept_summaries",
    "meta:cat_summaries",
    "admin:",
    "dept:",
    "queue:",
    "detail:",
    "citizen:",
    "staff_tasks:",
    "analytics:",
    "map:",
    "leave:",
    "reports:",
  ]);
}

export function invalidateReferenceCaches() {
  invalidateCache(["meta:", "admin:", "dept:", "queue:", "analytics:", "map:", "auth:"]);
}
