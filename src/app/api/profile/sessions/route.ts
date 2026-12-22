import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  assertInternalStaffSession,
  listStaffSessions,
  revokeStaffSessions,
} from "@/lib/profile-service";

export async function GET() {
  const session = await getSessionContext();
  const check = assertInternalStaffSession(session);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  const sessions = (await listStaffSessions(session)) ?? [];
  return NextResponse.json({ ok: true, sessions });
}

export async function DELETE(req: Request) {
  const session = await getSessionContext();
  const check = assertInternalStaffSession(session);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  const url = new URL(req.url);
  const querySessionId = url.searchParams.get("sessionId");
  const body = (await req.json().catch(() => ({}))) as {
    mode?: "ONE" | "ALL_OTHERS";
    sessionId?: string;
  };

  const targetSessionId = querySessionId || body.sessionId;
  const result =
    body.mode === "ALL_OTHERS" || !targetSessionId
      ? await revokeStaffSessions(session, { mode: "ALL_OTHERS" })
      : await revokeStaffSessions(session, { mode: "ONE", sessionId: targetSessionId });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  const sessions = (await listStaffSessions(session)) ?? [];
  return NextResponse.json({ ok: true, revokedCount: result.revokedCount, sessions });
}
