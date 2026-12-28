"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Clock, X } from "lucide-react";
import {
  AUTH_CHANNEL_NAME,
  AUTH_STORAGE_KEY,
  broadcastAuthEvent,
  clearClientSessionStorage,
  performClientLogout,
  type AuthBroadcastEvent,
} from "@/lib/logout-client";

const IDLE_MS = 60 * 60 * 1000; // 1 hour
const TOUCH_THROTTLE_MS = 60 * 1000; // 1 minute

function isProtectedPath(pathname: string): boolean {
  return (
    pathname.startsWith("/admin") ||
    pathname.startsWith("/staff") ||
    pathname.startsWith("/field-staff") ||
    pathname.startsWith("/profile") ||
    pathname.startsWith("/citizen/profile")
  );
}

export function SessionLifecycleGuard() {
  const pathname = usePathname() || "/";
  const [expiredNotice, setExpiredNotice] = useState(false);

  const authRef = useRef(false);
  const idleExpiresAtRef = useRef<number | null>(null);
  const maxExpiresAtRef = useRef<number | null>(null);
  const lastTouchSentRef = useRef<number>(0);
  const pendingActivityRef = useRef<boolean>(false);

  // Show expiry notice on landing page when redirected after session expiration
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const hasQueryFlag = params.get("session_expired") === "1";
    let hasStorageFlag = false;
    try {
      hasStorageFlag = Boolean(window.sessionStorage.getItem("samadhan_session_expired_notice"));
    } catch {
      hasStorageFlag = false;
    }
    if (hasQueryFlag || hasStorageFlag) {
      setExpiredNotice(true);
      try {
        window.sessionStorage.removeItem("samadhan_session_expired_notice");
      } catch {
        // ignore
      }
      if (hasQueryFlag) {
        params.delete("session_expired");
        const nextUrl =
          window.location.pathname +
          (params.toString() ? `?${params.toString()}` : "") +
          window.location.hash;
        window.history.replaceState({}, "", nextUrl);
      }
    }
  }, [pathname]);

  const syncFromServer = useCallback(async () => {
    try {
      const res = await fetch("/api/session", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        authenticated?: boolean;
        expired?: boolean;
        idleExpiresAt?: number | null;
        maxExpiresAt?: number | null;
      };
      if (data.authenticated) {
        authRef.current = true;
        idleExpiresAtRef.current = data.idleExpiresAt ?? Date.now() + IDLE_MS;
        maxExpiresAtRef.current = data.maxExpiresAt ?? null;
      } else {
        const wasAuth = authRef.current;
        authRef.current = false;
        idleExpiresAtRef.current = null;
        maxExpiresAtRef.current = null;
        if (data.expired || wasAuth || isProtectedPath(pathname)) {
          await performClientLogout({
            redirectTo: data.expired ? "/?session_expired=1" : "/",
            expiredReason: data.expired ? "inactivity" : undefined,
            skipApi: true,
          });
        }
      }
    } catch {
      // ignore transient network errors
    }
  }, [pathname]);

  const sendActivityTouch = useCallback(async () => {
    if (!authRef.current) return;
    const now = Date.now();
    if (now - lastTouchSentRef.current < TOUCH_THROTTLE_MS) {
      pendingActivityRef.current = true;
      return;
    }
    lastTouchSentRef.current = now;
    pendingActivityRef.current = false;
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "TOUCH_ACTIVITY" }),
        cache: "no-store",
      });
      if (res.status === 401) {
        authRef.current = false;
        await performClientLogout({
          redirectTo: "/?session_expired=1",
          expiredReason: "inactivity",
          skipApi: true,
        });
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as {
          idleExpiresAt?: number | null;
          maxExpiresAt?: number | null;
        };
        idleExpiresAtRef.current = data.idleExpiresAt ?? now + IDLE_MS;
        if (data.maxExpiresAt) maxExpiresAtRef.current = data.maxExpiresAt;
        broadcastAuthEvent({ type: "ACTIVITY", at: now });
      }
    } catch {
      // ignore transient errors
    }
  }, []);

  // Sync on mount and route navigation
  useEffect(() => {
    void syncFromServer();
    if (authRef.current) {
      void sendActivityTouch();
    }
  }, [pathname, syncFromServer, sendActivityTouch]);

  // Meaningful user interaction listeners + multi-tab sync + bfcache guard
  useEffect(() => {
    if (typeof window === "undefined") return;

    const onUserInteraction = () => {
      if (!authRef.current) return;
      const now = Date.now();
      idleExpiresAtRef.current = now + IDLE_MS;
      if (now - lastTouchSentRef.current >= TOUCH_THROTTLE_MS) {
        void sendActivityTouch();
      } else {
        pendingActivityRef.current = true;
      }
    };

    const interactionEvents = ["pointerdown", "keydown", "click", "touchstart"] as const;
    for (const evt of interactionEvents) {
      window.addEventListener(evt, onUserInteraction, { passive: true });
    }

    const checkExpiration = () => {
      if (!authRef.current) return;
      const now = Date.now();
      const idleExp = idleExpiresAtRef.current;
      const maxExp = maxExpiresAtRef.current;
      if ((idleExp && now >= idleExp) || (maxExp && now >= maxExp)) {
        authRef.current = false;
        void performClientLogout({
          redirectTo: "/?session_expired=1",
          expiredReason: "inactivity",
        });
        return;
      }
      if (pendingActivityRef.current && now - lastTouchSentRef.current >= TOUCH_THROTTLE_MS) {
        void sendActivityTouch();
      }
    };

    const interval = window.setInterval(checkExpiration, 30_000);

    const onVisibilityOrPageShow = (e: Event) => {
      if (e.type === "pageshow" && (e as PageTransitionEvent).persisted) {
        void syncFromServer();
        return;
      }
      if (document.visibilityState === "visible") {
        void syncFromServer();
      }
    };

    document.addEventListener("visibilitychange", onVisibilityOrPageShow);
    window.addEventListener("pageshow", onVisibilityOrPageShow);

    const handleAuthMessage = (msg: AuthBroadcastEvent) => {
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "LOGOUT") {
        authRef.current = false;
        clearClientSessionStorage();
        if (isProtectedPath(window.location.pathname) || window.location.pathname !== "/") {
          window.location.replace("/");
        }
      } else if (msg.type === "EXPIRED") {
        authRef.current = false;
        clearClientSessionStorage();
        try {
          window.sessionStorage.setItem("samadhan_session_expired_notice", msg.reason || "inactivity");
        } catch {
          // ignore
        }
        window.location.replace("/?session_expired=1");
      } else if (msg.type === "ACTIVITY" && authRef.current) {
        idleExpiresAtRef.current = msg.at + IDLE_MS;
      }
    };

    let ch: BroadcastChannel | null = null;
    try {
      if ("BroadcastChannel" in window) {
        ch = new BroadcastChannel(AUTH_CHANNEL_NAME);
        ch.onmessage = (ev) => handleAuthMessage(ev.data as AuthBroadcastEvent);
      }
    } catch {
      ch = null;
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key !== AUTH_STORAGE_KEY || !e.newValue) return;
      try {
        handleAuthMessage(JSON.parse(e.newValue) as AuthBroadcastEvent);
      } catch {
        // ignore
      }
    };
    window.addEventListener("storage", onStorage);

    return () => {
      for (const evt of interactionEvents) {
        window.removeEventListener(evt, onUserInteraction);
      }
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityOrPageShow);
      window.removeEventListener("pageshow", onVisibilityOrPageShow);
      window.removeEventListener("storage", onStorage);
      ch?.close();
    };
  }, [sendActivityTouch, syncFromServer]);

  if (!expiredNotice) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[100] max-w-sm rounded-lg border border-amber-200 bg-white px-4 py-3 shadow-lg flex items-start gap-2.5 text-xs text-[#17212B]"
    >
      <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
      <p className="flex-1 leading-relaxed font-medium">
        Your session has expired due to inactivity. Please log in again to continue.
      </p>
      <button
        type="button"
        onClick={() => setExpiredNotice(false)}
        aria-label="Dismiss session expired notification"
        className="p-0.5 rounded text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
      >
        <X className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
