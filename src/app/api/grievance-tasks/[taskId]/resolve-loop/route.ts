import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { resolveTaskHandoffLoop } from "@/lib/task-dependency-service";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ taskId: string }> }
) {
  const { taskId } = await context.params;
  const session = await getSessionContext();
  if (session.isSupervisory && session.readOnly) {
    return NextResponse.json(
      { error: "Read-only Admin Supervisory Mode: return to Admin to resolve loop alerts." },
      { status: 403 }
    );
  }
  const body = (await req.json().catch(() => ({}))) as {
    action?: "ASSIGN_DEPARTMENT" | "APPROVE_TRANSFER" | "RETURN_FOR_CLARIFICATION";
    targetDepartmentId?: string;
    resolutionNote?: string;
    remarks?: string;
  };

  const res = await resolveTaskHandoffLoop(session, decodeURIComponent(taskId).trim(), {
    action: body.action,
    targetDepartmentId: body.targetDepartmentId ?? "",
    resolutionNote: body.resolutionNote ?? body.remarks ?? "",
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
