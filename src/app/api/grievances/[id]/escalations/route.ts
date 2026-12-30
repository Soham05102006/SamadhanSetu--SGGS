import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  evaluateMissedDeadlines,
  getGrievanceEscalationOverview,
} from "@/lib/escalation-service";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const grievanceId = decodeURIComponent(id).trim().toUpperCase();
  const session = await getSessionContext();
  const res = await getGrievanceEscalationOverview(session, grievanceId);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const grievanceId = decodeURIComponent(id).trim().toUpperCase();
  const session = await getSessionContext();
  if (!session.isAuthenticated || session.role === "CITIZEN") {
    return NextResponse.json(
      { error: "Forbidden: staff or Admin role required to evaluate SLA deadlines." },
      { status: 403 }
    );
  }
  if (session.isSupervisory && session.readOnly) {
    return NextResponse.json(
      { error: "Read-only Admin Supervisory Mode: return to Admin to evaluate SLA." },
      { status: 403 }
    );
  }

  const evalRes = await evaluateMissedDeadlines({ grievanceId });
  const overview = await getGrievanceEscalationOverview(session, grievanceId);
  if (!overview.ok) {
    return NextResponse.json({ error: overview.error }, { status: overview.httpStatus });
  }
  return NextResponse.json(
    { ...overview, evaluation: evalRes },
    { headers: { "Cache-Control": "no-store" } }
  );
}
