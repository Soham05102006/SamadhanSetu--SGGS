// Lightweight server-side TTL cache & timing instrumentation for Samadhan Setu.
// IMPORTANT:
// - Never store citizen PII or per-user sensitive records in shared cache keys.
// - Always invalidate affected prefixes immediately after mutations.

interface CacheEntry {
  value: unknown;
  expiresAt: number;
  staleUntil: number;
}

const g = globalThis as typeof globalThis & {
  __samadhanCache?: Map<string, CacheEntry>;
  __samadhanCacheStats?: { hits: number; staleHits: number; misses: number; invalidations: number };
};

function getStats() {
  if (!g.__samadhanCacheStats) {
    g.__samadhanCacheStats = { hits: 0, staleHits: 0, misses: 0, invalidations: 0 };
  }
  return g.__samadhanCacheStats;
}

export function getCacheMetrics() {
  const s = getStats();
  const total = s.hits + s.staleHits + s.misses;
  return {
    ...s,
    entries: getStore().size,
    hitRatePct: total > 0 ? Math.round(((s.hits + s.staleHits) / total) * 1000) / 10 : 0,
  };
}

function getStore(): Map<string, CacheEntry> {
  if (!g.__samadhanCache) {
    g.__samadhanCache = new Map<string, CacheEntry>();
  }
  return g.__samadhanCache;
}

export function setCached<T>(key: string, ttlMs: number, value: T): T {
  const store = getStore();
  const now = Date.now();
  store.set(key, { value, expiresAt: now + ttlMs, staleUntil: now + ttlMs });
  return value;
}

export function getCached<T>(key: string, ttlMs: number, loader: () => T): T {
  const store = getStore();
  const now = Date.now();
  const hit = store.get(key);
  if (hit && hit.expiresAt > now) {
    getStats().hits++;
    return hit.value as T;
  }

  getStats().misses++;
  const t0 = performance.now();
  const value = loader();
  const ms = Math.round((performance.now() - t0) * 10) / 10;
  if (ms >= 120) {
    console.info(`[perf] slow computation ${key} (${ms}ms)`);
  }

  const end = Date.now();
  store.set(key, { value, expiresAt: end + ttlMs, staleUntil: end + ttlMs });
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
    getStats().hits++;
    return hit.value as T;
  }

  if (!gInflight.__samadhanCacheInflight) {
    gInflight.__samadhanCacheInflight = new Map<string, Promise<unknown>>();
  }
  const existing = gInflight.__samadhanCacheInflight.get(key);
  if (existing) {
    return existing as Promise<T>;
  }

  getStats().misses++;
  const t0 = performance.now();
  const promise = loader()
    .then((value) => {
      const ms = Math.round((performance.now() - t0) * 10) / 10;
      if (ms >= 120) {
        console.info(`[perf] slow computation ${key} (${ms}ms)`);
      }
      const end = Date.now();
      store.set(key, { value, expiresAt: end + ttlMs, staleUntil: end + ttlMs });
      return value;
    })
    .finally(() => {
      gInflight.__samadhanCacheInflight?.delete(key);
    });

  gInflight.__samadhanCacheInflight.set(key, promise);
  return promise;
}

/**
 * Bounded Stale-While-Revalidate cache with in-flight coalescing.
 * - Within `freshTtlMs`: returns cached value immediately.
 * - Between `freshTtlMs` and `freshTtlMs + staleTtlMs`: returns bounded stale value and
 *   triggers one coalesced background refresh (never serves stale indefinitely).
 * - Cleared immediately when `invalidateAllOperationalCaches()` runs after mutations.
 */
export async function getCachedSWR<T>(
  key: string,
  freshTtlMs: number,
  staleTtlMs: number,
  loader: () => Promise<T>
): Promise<T> {
  const store = getStore();
  const now = Date.now();
  const hit = store.get(key);

  if (hit && hit.expiresAt > now) {
    getStats().hits++;
    return hit.value as T;
  }

  if (!gInflight.__samadhanCacheInflight) {
    gInflight.__samadhanCacheInflight = new Map<string, Promise<unknown>>();
  }

  const startRefresh = () => {
    const existing = gInflight.__samadhanCacheInflight!.get(key);
    if (existing) return existing as Promise<T>;
    const p = loader()
      .then((value) => {
        const end = Date.now();
        store.set(key, {
          value,
          expiresAt: end + freshTtlMs,
          staleUntil: end + freshTtlMs + staleTtlMs,
        });
        return value;
      })
      .finally(() => {
        gInflight.__samadhanCacheInflight?.delete(key);
      });
    gInflight.__samadhanCacheInflight!.set(key, p);
    return p;
  };

  if (hit && hit.staleUntil > now) {
    getStats().staleHits++;
    void startRefresh().catch(() => {});
    return hit.value as T;
  }

  getStats().misses++;
  return startRefresh();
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
  getStats().invalidations++;
  if (prefixes.length === 0) {
    store.clear();
    return;
  }
  for (const key of store.keys()) {
    if (prefixes.some((p) => key.startsWith(p))) {
      store.delete(key);
    }
  }
  if (gInflight.__samadhanCacheInflight) {
    for (const key of gInflight.__samadhanCacheInflight.keys()) {
      if (prefixes.some((p) => key.startsWith(p))) {
        gInflight.__samadhanCacheInflight.delete(key);
      }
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
    "cit:map:",
    "staff:map:",
    "cat:map:",
    "leave:",
    "reports:",
  ]);
}

export function invalidateReferenceCaches() {
  invalidateCache([
    "meta:",
    "admin:",
    "dept:",
    "queue:",
    "analytics:",
    "map:",
    "cit:map:",
    "staff:map:",
    "cat:map:",
    "auth:",
  ]);
}
