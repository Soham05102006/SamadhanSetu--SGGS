import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionContext, isStaffRole } from "@/lib/auth";
import {
  getSilentCitizenSummary,
  markCitizenDeclinedResponse,
  processSilentCitizenReminders,
} from "@/lib/silent-citizen-service";

function hasValidSchedulerToken(req: Request): boolean {
  const expected =
    process.env.HEALTH_CHECK_TOKEN?.trim() || process.env.CRON_SECRET?.trim() || "";
  if (!expected) return false;
  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token || token.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expected));
}

export async function GET(req: Request) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !isStaffRole(session.role)) {
    return NextResponse.json({ error: "Forbidden: staff access required." }, { status: 403 });
  }
  const { searchParams } = new URL(req.url);
  const grievanceId = searchParams.get("grievanceId");
  if (!grievanceId) {
    return NextResponse.json({ error: "grievanceId is required." }, { status: 400 });
  }
  const items = await getSilentCitizenSummary(grievanceId);
  return NextResponse.json({ items }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const isCron = hasValidSchedulerToken(req);
  const session = isCron ? null : await getSessionContext();
  if (!isCron && (!session?.isAuthenticated || !isStaffRole(session.role))) {
    return NextResponse.json(
      { error: "Unauthorized: valid scheduler token or staff session required." },
      { status: 401 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    action?: "PROCESS_REMINDERS" | "DECLINE_INFO";
    grievanceId?: string;
    requestId?: string;
    limit?: number;
  };

  if (body.action === "DECLINE_INFO" && body.grievanceId && body.requestId && session) {
    await markCitizenDeclinedResponse(body.grievanceId, body.requestId, session);
    return NextResponse.json({ ok: true });
  }

  const result = await processSilentCitizenReminders({ limit: body.limit });
  return NextResponse.json(result);
}
