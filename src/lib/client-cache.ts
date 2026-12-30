"use client";

import { useEffect, useRef, useState } from "react";

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const responseCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();
const SYNC_EVENT = "samadhansetu:data-updated";
const SYNC_CHANNEL = "samadhansetu-sync";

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

export function notifyGrievanceDataChanged() {
  invalidateClientCache();
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SYNC_EVENT));
    if (typeof BroadcastChannel !== "undefined") {
      try {
        const ch = new BroadcastChannel(SYNC_CHANNEL);
        ch.postMessage({ type: "data-updated", ts: Date.now() });
        ch.close();
      } catch {
        // Ignore BroadcastChannel errors in restricted contexts
      }
    }
  }
}

export function useAutoRefreshOnDataChange(
  onRefresh: () => void | Promise<void>,
  pollIntervalMs = 30_000
) {
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;
  const lastTriggerRef = useRef(0);

  useEffect(() => {
    const trigger = (force = false) => {
      const now = Date.now();
      if (!force && now - lastTriggerRef.current < 2000) return;
      lastTriggerRef.current = now;
      invalidateClientCache();
      void refreshRef.current();
    };

    const onSyncEvent = () => trigger(true);
    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        trigger(false);
      }
    };

    window.addEventListener(SYNC_EVENT, onSyncEvent);
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    let ch: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        ch = new BroadcastChannel(SYNC_CHANNEL);
        ch.onmessage = () => trigger(true);
      } catch {
        ch = null;
      }
    }

    const timer =
      pollIntervalMs > 0
        ? window.setInterval(() => {
            if (document.visibilityState === "visible") {
              trigger(false);
            }
          }, pollIntervalMs)
        : null;

    return () => {
      window.removeEventListener(SYNC_EVENT, onSyncEvent);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      if (ch) ch.close();
      if (timer !== null) window.clearInterval(timer);
    };
  }, [pollIntervalMs]);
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
