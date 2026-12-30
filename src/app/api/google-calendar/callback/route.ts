import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  exchangeGoogleCodeForTokens,
  recordGoogleCalendarAudit,
  saveGoogleCalendarConnection,
} from "@/lib/google-calendar/google-calendar-service";
import {
  GCAL_STATE_COOKIE,
  verifySignedOAuthState,
} from "@/lib/google-calendar/token-crypto";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const oauthError = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  const stateParam = url.searchParams.get("state") || "";

  const session = await getSessionContext();
  const cookieStore = await cookies();
  const stateCookie = cookieStore.get(GCAL_STATE_COOKIE)?.value || "";

  const redirectWithStatus = (returnTo: string, status: string, reason?: string) => {
    const target = new URL(returnTo.startsWith("/") ? returnTo : "/field-staff", url.origin);
    target.searchParams.set("gcal", status);
    if (reason) target.searchParams.set("reason", reason);
    const res = NextResponse.redirect(target);
    res.cookies.delete(GCAL_STATE_COOKIE);
    return res;
  };

  if (!session.isAuthenticated || !session.userId) {
    return redirectWithStatus("/login", "error", "unauthenticated");
  }

  if (oauthError) {
    const db = await getDb();
    await recordGoogleCalendarAudit(db, {
      userId: session.userId,
      actorUserId: session.userId,
      eventType: "OAUTH_DENIED",
      status: "FAILED",
      details: `Google OAuth denied: ${oauthError}`,
    });
    return redirectWithStatus("/field-staff", "error", oauthError);
  }

  if (!stateParam || !stateCookie || stateParam !== stateCookie) {
    return redirectWithStatus("/field-staff", "error", "invalid_oauth_state");
  }

  const parsedState = verifySignedOAuthState(stateParam, session.userId);
  if (!parsedState) {
    return redirectWithStatus("/field-staff", "error", "expired_or_invalid_state");
  }

  if (!code) {
    return redirectWithStatus(parsedState.returnTo, "error", "missing_auth_code");
  }

  try {
    const exchanged = await exchangeGoogleCodeForTokens(code, url.origin);
    await saveGoogleCalendarConnection(session.userId, {
      email: exchanged.email,
      refreshToken: exchanged.refreshToken,
      scopes: exchanged.scopes,
    });
    return redirectWithStatus(parsedState.returnTo, "connected");
  } catch (err) {
    const reason = err instanceof Error ? err.message : "oauth_exchange_failed";
    const db = await getDb();
    await recordGoogleCalendarAudit(db, {
      userId: session.userId,
      actorUserId: session.userId,
      eventType: "OAUTH_CONNECT_FAILED",
      status: "FAILED",
      details: reason,
    });
    return redirectWithStatus(parsedState.returnTo, "error", reason.slice(0, 120));
  }
}
