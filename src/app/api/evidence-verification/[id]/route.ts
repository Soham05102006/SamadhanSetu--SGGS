import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  loadVerificationReportById,
  runEvidenceVerification,
} from "@/lib/evidence-verification/verification-service";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || session.role === "CITIZEN") {
    return NextResponse.json({ error: "Forbidden: authorized staff/officer session required." }, { status: 403 });
  }
  const { id } = await context.params;
  const cleanId = decodeURIComponent(id).trim().toUpperCase();
  const report = await loadVerificationReportById(cleanId);
  if (!report) {
    return NextResponse.json({ error: "Verification report not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, verification: report });
}

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionContext();
  if (
    !session.isAuthenticated ||
    (session.role !== "ADMIN" && session.role !== "DEPT_OFFICER" && session.role !== "CATEGORY_OFFICER")
  ) {
    return NextResponse.json({ error: "Forbidden: officer or admin role required to re-run verification." }, { status: 403 });
  }
  const { id } = await context.params;
  const cleanId = decodeURIComponent(id).trim().toUpperCase();
  const existing = await loadVerificationReportById(cleanId);
  if (!existing) {
    return NextResponse.json({ error: "Verification record not found." }, { status: 404 });
  }
  const res = await runEvidenceVerification({
    grievanceId: existing.grievance_id,
    taskId: existing.task_id,
    evidenceId: existing.evidence_id,
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: 500 });
  }
  return NextResponse.json(res);
}
