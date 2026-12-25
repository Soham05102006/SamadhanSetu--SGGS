"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { SessionContext } from "./types";

const GUEST_SESSION: SessionContext = {
  userId: null,
  isAuthenticated: false,
  role: "CITIZEN",
  actorName: "Guest User",
  departmentIds: [],
  categoryIds: [],
};

export function usePortalSession(initialSession?: SessionContext | null) {
  const router = useRouter();
  const [session, setSession] = useState<SessionContext>(initialSession ?? GUEST_SESSION);
  const [loading, setLoading] = useState(!initialSession);

  useEffect(() => {
    if (initialSession) {
      setSession(initialSession);
      setLoading(false);
    }
  }, [initialSession]);

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch("/api/session", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        session?: SessionContext;
        authenticated?: boolean;
      };
      if (data.session) {
        setSession({
          ...data.session,
          isAuthenticated: Boolean(data.authenticated ?? data.session.isAuthenticated),
        });
      }
    } catch {
      // keep current session state on transient network errors
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initialSession) {
      refreshSession();
    }
  }, [initialSession, refreshSession]);

  const logout = useCallback(
    async (redirectTo = "/") => {
      try {
        await fetch("/api/session", { method: "DELETE" });
      } catch {
        // ignore
      }
      setSession(GUEST_SESSION);
      router.push(redirectTo);
      router.refresh();
    },
    [router]
  );

  return { session, loading, refreshSession, logout };
}
