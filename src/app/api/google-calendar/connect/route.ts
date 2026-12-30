import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { buildGoogleAuthUrl, getGoogleOAuthConfig } from "@/lib/google-calendar/google-calendar-service";
import {
  createSignedOAuthState,
  GCAL_STATE_COOKIE,
} from "@/lib/google-calendar/token-crypto";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json({ error: "Unauthorized: authentication required." }, { status: 401 });
  }
  if (session.role === "CITIZEN") {
    return NextResponse.json(
      { error: "Forbidden: Google Calendar connection is only available for staff and officers." },
      { status: 403 }
    );
  }

  const url = new URL(req.url);
  const cfg = getGoogleOAuthConfig(url.origin);
  if (!cfg.configured) {
    if (url.searchParams.get("mode") === "json") {
      return NextResponse.json(
        {
          error:
            "Google Calendar OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in environment variables.",
        },
        { status: 503 }
      );
    }
    return NextResponse.redirect(
      new URL("/field-staff?gcal=error&reason=not_configured", url.origin)
    );
  }

  const returnTo = url.searchParams.get("returnTo") || "/field-staff";
  const state = createSignedOAuthState(session.userId, returnTo);
  const authUrl = buildGoogleAuthUrl(state, url.origin);

  const response =
    url.searchParams.get("mode") === "json"
      ? NextResponse.json({ authUrl })
      : NextResponse.redirect(authUrl);

  response.cookies.set(GCAL_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });

  return response;
}
