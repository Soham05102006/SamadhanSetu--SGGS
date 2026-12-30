import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  getCitizenGrievanceTasksSummary,
  getGrievanceWorkflowOverview,
} from "@/lib/task-dependency-service";
import { canSessionViewGrievanceWorkflow } from "@/lib/task-dependency-shared";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  if (session.role === "CITIZEN") {
    const db = await getDb();
    const access = await canSessionViewGrievanceWorkflow(db, session, id);
    if (!access.grievance) {
      return NextResponse.json({ error: "Complaint not found." }, { status: 404 });
    }
    if (!access.allowed) {
      return NextResponse.json({ error: "Forbidden: outside your grievance scope." }, { status: 403 });
    }
    const summary = await getCitizenGrievanceTasksSummary(db, id);
    return NextResponse.json(
      {
        ok: true,
        grievanceId: id,
        grievanceStatus: String(access.grievance.status),
        ...summary,
      },
      { status: 200 }
    );
  }

  const res = await getGrievanceWorkflowOverview(session, id);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res, { status: 200 });
}
