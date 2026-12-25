import { NextResponse } from "next/server";
import { getSessionContext, type WorkflowAction } from "@/lib/auth";
import { getGrievanceDetail, performWorkflowAction } from "@/lib/grievance-service";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const cleanId = decodeURIComponent(id).trim().toUpperCase();
  const { searchParams } = new URL(req.url);
  const publicTrack = searchParams.get("publicTrack") === "1";
  const session = await getSessionContext();

  if (!publicTrack && (!session.isAuthenticated || !session.userId)) {
    return NextResponse.json(
      { error: "Please sign in to track your submitted complaints." },
      { status: 401 }
    );
  }

  const detail = await getGrievanceDetail(session, cleanId, { publicTrack });
  if (!detail) {
    return NextResponse.json({ error: "Grievance not found" }, { status: 404 });
  }
  if ("forbidden" in detail && detail.forbidden) {
    return NextResponse.json(
      {
        error:
          session.role === "CITIZEN"
            ? "Access denied: you can only track complaints submitted from your own account."
            : "Forbidden for your role/department scope",
      },
      { status: 403 }
    );
  }
  return NextResponse.json(detail);
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json(
      { error: "Please sign in to perform this action." },
      { status: 401 }
    );
  }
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
    newPriority?: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
    resolutionText?: string;
    targetDepartmentId?: string;
    targetCategoryId?: string;
    assignedUserId?: string;
    assignedTeam?: string;
    rating?: number;
    lat?: number;
    lng?: number;
    resolvedAddress?: string;
    wardName?: string;
    locationMethod?: string;
  };

  if (!body.action) {
    return NextResponse.json({ error: "action is required" }, { status: 400 });
  }

  const result = await performWorkflowAction(session, id, body);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.httpStatus });
  }

  const updated = await getGrievanceDetail(session, id);
  return NextResponse.json(updated);
}
