import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  getLoopDetectionRules,
  listHandoffAlerts,
  updateLoopDetectionRules,
} from "@/lib/task-dependency-service";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);
  if (searchParams.get("action") === "rules") {
    const res = await getLoopDetectionRules(session);
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.httpStatus });
    return NextResponse.json(res, { headers: { "Cache-Control": "no-store" } });
  }

  const res = await listHandoffAlerts(session, {
    status: searchParams.get("status") ?? undefined,
    grievanceId: searchParams.get("grievanceId") ?? undefined,
    includeHistory: searchParams.get("includeHistory") !== "false",
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(req: Request) {
  const session = await getSessionContext();
  if (session.isSupervisory && session.readOnly) {
    return NextResponse.json(
      { error: "Read-only Admin Supervisory Mode: return to Admin to update rules." },
      { status: 403 }
    );
  }
  const body = (await req.json().catch(() => ({}))) as {
    ruleId?: string;
    ruleName?: string;
    maxUnchangedRevisits?: number;
    minTransfersBeforeLoop?: number;
    requireMaterialChange?: boolean;
    freezeOnLoop?: boolean;
    autoEscalateToSenior?: boolean;
  };
  const res = await updateLoopDetectionRules(session, body);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
