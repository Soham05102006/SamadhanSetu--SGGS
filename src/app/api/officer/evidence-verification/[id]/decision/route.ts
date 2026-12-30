import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { submitOfficerEvidenceDecision } from "@/lib/evidence-verification/verification-service";
import type { OfficerDecisionType } from "@/lib/evidence-verification/verification-types";

export const dynamic = "force-dynamic";

const ALLOWED_DECISIONS = new Set<OfficerDecisionType>([
  "APPROVED",
  "REJECTED",
  "ADDITIONAL_EVIDENCE_REQUIRED",
  "SENT_BACK",
]);

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionContext();
  const { id } = await context.params;
  const verificationId = decodeURIComponent(id).trim().toUpperCase();
  const body = (await req.json().catch(() => ({}))) as {
    decision?: OfficerDecisionType;
    reasonCode?: string;
    reasonText?: string;
  };

  if (!body.decision || !ALLOWED_DECISIONS.has(body.decision)) {
    return NextResponse.json(
      { error: "Valid decision is required (APPROVED, REJECTED, ADDITIONAL_EVIDENCE_REQUIRED, SENT_BACK)." },
      { status: 400 }
    );
  }

  const res = await submitOfficerEvidenceDecision({
    session,
    verificationId,
    decision: body.decision,
    reasonCode: body.reasonCode,
    reasonText: body.reasonText,
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
