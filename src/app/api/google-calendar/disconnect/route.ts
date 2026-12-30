import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { disconnectGoogleCalendar } from "@/lib/google-calendar/google-calendar-service";

export const dynamic = "force-dynamic";

export async function POST() {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json({ error: "Unauthorized: authentication required." }, { status: 401 });
  }
  if (session.role === "CITIZEN") {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  await disconnectGoogleCalendar(session.userId, session.userId);
  return NextResponse.json({ ok: true, connectionStatus: "DISCONNECTED" });
}
