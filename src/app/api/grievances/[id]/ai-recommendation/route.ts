import { NextResponse } from "next/server";
import {
  generateDecisionSupportRecommendation,
  recordRecommendationFeedback,
} from "@/lib/ai-decision-service";
import { getSessionContext, isStaffRole } from "@/lib/auth";
import type { PriorityLevel } from "@/lib/types";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionContext();
  if (!isStaffRole(session.role)) {
    return NextResponse.json({ error: "Staff or Admin role required." }, { status: 403 });
  }
  const { id } = await context.params;
  const { searchParams } = new URL(req.url);
  const refresh = searchParams.get("refresh") === "true";

  const rec = await generateDecisionSupportRecommendation(id.toUpperCase(), refresh);
  if (!rec) {
    return NextResponse.json({ error: "Grievance not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, recommendation: rec });
}

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionContext();
  if (!isStaffRole(session.role)) {
    return NextResponse.json({ error: "Staff or Admin role required." }, { status: 403 });
  }
  const { id } = await context.params;
  const rec = await generateDecisionSupportRecommendation(id.toUpperCase(), true);
  if (!rec) {
    return NextResponse.json({ error: "Grievance not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, recommendation: rec });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionContext();
  if (!isStaffRole(session.role)) {
    return NextResponse.json({ error: "Staff or Admin role required." }, { status: 403 });
  }
  if (session.isSupervisory && session.readOnly) {
    return NextResponse.json(
      { error: "Read-only Admin Supervisory Mode: exit supervisory view to submit feedback." },
      { status: 403 }
    );
  }
  const { id } = await context.params;
  const body = (await req.json()) as {
    recommendationId?: string;
    decision?: "ACCEPT" | "MODIFY" | "REJECT";
    reason?: string;
    actualDepartmentId?: string;
    actualPriority?: PriorityLevel;
  };

  if (!body.decision || !["ACCEPT", "MODIFY", "REJECT"].includes(body.decision)) {
    return NextResponse.json({ error: "Valid decision (ACCEPT, MODIFY, REJECT) is required." }, { status: 400 });
  }

  const res = await recordRecommendationFeedback(session, id.toUpperCase(), {
    recommendationId: body.recommendationId,
    decision: body.decision,
    reason: body.reason,
    actualDepartmentId: body.actualDepartmentId,
    actualPriority: body.actualPriority,
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
