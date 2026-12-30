import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { resolveHandoffAlert } from "@/lib/task-dependency-service";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ alertId: string }> }
) {
  const { alertId } = await context.params;
  const session = await getSessionContext();
  if (session.isSupervisory && session.readOnly) {
    return NextResponse.json(
      { error: "Read-only Admin Supervisory Mode: return to Admin to resolve alerts." },
      { status: 403 }
    );
  }
  const body = (await req.json().catch(() => ({}))) as {
    action?: "ASSIGN_DEPARTMENT" | "APPROVE_TRANSFER" | "RETURN_FOR_CLARIFICATION";
    targetDepartmentId?: string;
    remarks?: string;
    resolutionNote?: string;
  };
  const res = await resolveHandoffAlert(session, decodeURIComponent(alertId).trim(), {
    action: body.action,
    targetDepartmentId: body.targetDepartmentId,
    remarks: body.remarks ?? body.resolutionNote ?? "",
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
