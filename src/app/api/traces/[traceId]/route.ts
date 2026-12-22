import { NextResponse } from "next/server";
import { canAccessGrievance, getSessionContext, isStaffRole } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getObservabilityConfig } from "@/lib/observability";

export async function GET(
  _req: Request,
  context: { params: Promise<{ traceId: string }> }
) {
  const { traceId } = await context.params;
  const session = await getSessionContext();
  if (!isStaffRole(session.role)) {
    return NextResponse.json({ error: "Forbidden: staff role required to view traces." }, { status: 403 });
  }

  const db = await getDb();
  const spans = (await db
    .prepare("SELECT * FROM agent_runs WHERE trace_id = ? ORDER BY step_order ASC")
    .all(traceId)) as Record<string, unknown>[];

  if (spans.length === 0) {
    return NextResponse.json({ error: "Trace not found" }, { status: 404 });
  }

  const grievanceId = String(spans[0].grievance_id);
  const gRow = (await db
    .prepare("SELECT department_id, category_id, sensitive FROM grievances WHERE grievance_id = ?")
    .get(grievanceId)) as { department_id: string; category_id: string; sensitive: number } | undefined;

  if (
    gRow &&
    !canAccessGrievance(session, {
      department_id: gRow.department_id,
      category_id: gRow.category_id,
      sensitive: Boolean(gRow.sensitive),
    })
  ) {
    return NextResponse.json({ error: "Forbidden for your role/scope" }, { status: 403 });
  }

  const cfg = getObservabilityConfig();
  return NextResponse.json({
    traceId,
    platformName: cfg.platformName,
    externalUrl: cfg.externalTemplate
      ? cfg.externalTemplate.replace("{traceId}", encodeURIComponent(traceId))
      : null,
    grievanceId,
    totalDurationMs: spans.reduce((acc, s) => acc + Number(s.duration_ms ?? 0), 0),
    spans: spans.map((s) => ({
      run_id: String(s.run_id),
      step_order: Number(s.step_order),
      agent_name: String(s.agent_name),
      confidence: s.confidence,
      outcome: String(s.outcome),
      routing_decision: String(s.routing_decision),
      policy_rule: String(s.policy_rule),
      action_taken: s.action_taken ? String(s.action_taken) : null,
      evidence: JSON.parse(String(s.evidence_json || "[]")),
      duration_ms: Number(s.duration_ms ?? 0),
      created_at: String(s.created_at),
    })),
  });
}
