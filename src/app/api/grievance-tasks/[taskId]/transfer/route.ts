import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { transferGrievanceTask } from "@/lib/task-dependency-service";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ taskId: string }> }
) {
  const { taskId } = await context.params;
  const session = await getSessionContext();
  if (session.isSupervisory && session.readOnly) {
    return NextResponse.json(
      { error: "Read-only Admin Supervisory Mode: return to Admin to transfer tasks." },
      { status: 403 }
    );
  }
  const headerIdem = req.headers.get("Idempotency-Key") ?? undefined;
  const body = (await req.json().catch(() => ({}))) as {
    toDepartmentId?: string;
    reason?: string;
    updatedTitle?: string;
    updatedDescription?: string;
    idempotencyKey?: string;
  };

  const res = await transferGrievanceTask(session, decodeURIComponent(taskId).trim(), {
    toDepartmentId: body.toDepartmentId ?? "",
    reason: body.reason ?? "",
    updatedTitle: body.updatedTitle,
    updatedDescription: body.updatedDescription,
    idempotencyKey: body.idempotencyKey ?? headerIdem,
  });
  if (!res.ok) {
    return NextResponse.json(res, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
