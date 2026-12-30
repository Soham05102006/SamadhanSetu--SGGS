import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getGoogleCalendarConnectionStatus } from "@/lib/google-calendar/google-calendar-service";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json({ error: "Unauthorized: authentication required." }, { status: 401 });
  }
  if (session.role === "CITIZEN") {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const requestedUserId = searchParams.get("userId")?.trim();

  // Only Officers / Admin can check another staff member's connection status (no tokens returned)
  let targetUserId = session.userId;
  if (requestedUserId && requestedUserId !== session.userId) {
    if (session.role !== "DEPT_OFFICER" && session.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: cannot inspect another user's Google Calendar status." },
        { status: 403 }
      );
    }
    targetUserId = requestedUserId;
  }

  const status = await getGoogleCalendarConnectionStatus(targetUserId);
  return NextResponse.json(status, {
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}
