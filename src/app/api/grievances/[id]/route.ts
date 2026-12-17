import { NextResponse } from "next/server";
import { getSessionContext, type WorkflowAction } from "@/lib/auth";
import { getGrievanceDetail, performWorkflowAction } from "@/lib/grievance-service";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getSessionContext();
  const detail = getGrievanceDetail(session, id);
  if (!detail) {
    return NextResponse.json({ error: "Grievance not found" }, { status: 404 });
  }
  if (detail.forbidden) {
    return NextResponse.json({ error: "Forbidden for your role/department scope" }, { status: 403 });
  }
  return NextResponse.json(detail);
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getSessionContext();
  if (session.isSupervisory && session.readOnly) {
    return NextResponse.json(
      { error: "Read-only Admin Supervisory Mode: return to Admin or use explicit elevation to mutate records." },
      { status: 403 }
    );
  }
  const body = (await req.json()) as {
    action: WorkflowAction;
    note?: string;
    question?: string;
    newStatus?: string;
    resolutionText?: string;
    targetDepartmentId?: string;
    targetCategoryId?: string;
    assignedUserId?: string;
    assignedTeam?: string;
  };

  if (!body.action) {
    return NextResponse.json({ error: "action is required" }, { status: 400 });
  }

  const result = performWorkflowAction(session, id, body);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.httpStatus });
  }

  const updated = getGrievanceDetail(session, id);
  return NextResponse.json(updated);
}

