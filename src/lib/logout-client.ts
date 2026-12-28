"use client";

const AUTH_BROADCAST_CHANNEL = "samadhan_auth";
const AUTH_EVENT_STORAGE_KEY = "samadhan_auth_event";

export interface AuthBroadcastEvent {
  type: "LOGOUT" | "EXPIRED" | "ACTIVITY";
  at: number;
  reason?: string;
}

export function broadcastAuthEvent(event: AuthBroadcastEvent): void {
  if (typeof window === "undefined") return;
  try {
    if ("BroadcastChannel" in window) {
      const ch = new BroadcastChannel(AUTH_BROADCAST_CHANNEL);
      ch.postMessage(event);
      ch.close();
    }
  } catch {
    // ignore BroadcastChannel failures
  }
  try {
    window.localStorage.setItem(AUTH_EVENT_STORAGE_KEY, JSON.stringify(event));
  } catch {
    // ignore storage quota/privacy mode failures
  }
}

export function clearClientSessionStorage(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem("samadhan_last_activity");
    window.localStorage.removeItem("samadhan_session_meta");
  } catch {
    // ignore
  }
  try {
    for (let i = window.sessionStorage.length - 1; i >= 0; i -= 1) {
      const k = window.sessionStorage.key(i);
      if (!k) continue;
      if (k !== "samadhan_session_expired_notice") {
        window.sessionStorage.removeItem(k);
      }
    }
  } catch {
    // ignore
  }
}

export async function performClientLogout(options?: {
  redirectTo?: string;
  expiredReason?: string;
  skipApi?: boolean;
}): Promise<void> {
  const redirectTo = options?.redirectTo ?? "/";
  if (!options?.skipApi) {
    try {
      await fetch("/api/session", { method: "DELETE", cache: "no-store" });
    } catch {
      // continue client cleanup even if network fails
    }
  }

  clearClientSessionStorage();
  if (options?.expiredReason) {
    try {
      window.sessionStorage.setItem("samadhan_session_expired_notice", options.expiredReason);
    } catch {
      // ignore
    }
    broadcastAuthEvent({
      type: "EXPIRED",
      at: Date.now(),
      reason: options.expiredReason,
    });
  } else {
    broadcastAuthEvent({ type: "LOGOUT", at: Date.now() });
  }

  if (typeof window !== "undefined") {
    // Replace history entry so browser Back navigation cannot return to a protected dashboard
    window.location.replace(redirectTo);
  }
}

export const AUTH_CHANNEL_NAME = AUTH_BROADCAST_CHANNEL;
export const AUTH_STORAGE_KEY = AUTH_EVENT_STORAGE_KEY;
