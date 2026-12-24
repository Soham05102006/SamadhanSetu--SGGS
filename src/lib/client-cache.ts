"use client";

import { useEffect, useState } from "react";

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const responseCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();

export function invalidateClientCache(urlPrefix?: string) {
  if (!urlPrefix) {
    responseCache.clear();
    return;
  }
  for (const key of responseCache.keys()) {
    if (key.startsWith(urlPrefix)) {
      responseCache.delete(key);
    }
  }
}

export function getCachedSnapshot<T>(url: string, maxStaleMs = 120_000): T | undefined {
  const cached = responseCache.get(url);
  if (!cached) return undefined;
  if (Date.now() - cached.expiresAt > maxStaleMs) return undefined;
  return cached.data as T;
}

export async function cachedFetchJson<T>(
  url: string,
  ttlMs = 15_000,
  signal?: AbortSignal
): Promise<T> {
  const now = Date.now();
  const cached = responseCache.get(url);
  if (cached && cached.expiresAt > now) {
    return cached.data as T;
  }

  const existingInflight = inflightRequests.get(url);
  if (existingInflight && !signal) {
    return existingInflight as Promise<T>;
  }

  const reqPromise = fetch(url, { signal })
    .then(async (res) => {
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json = (await res.json()) as T;
      responseCache.set(url, { data: json, expiresAt: Date.now() + ttlMs });
      return json;
    })
    .finally(() => {
      inflightRequests.delete(url);
    });

  if (!signal) {
    inflightRequests.set(url, reqPromise);
  }
  return reqPromise;
}

export function useDebouncedValue<T>(value: T, delayMs = 280): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
