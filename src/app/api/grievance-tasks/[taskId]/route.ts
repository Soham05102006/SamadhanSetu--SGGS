import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { updateGrievanceTaskProgress } from "@/lib/task-dependency-service";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ taskId: string }> }
) {
  const { taskId } = await context.params;
  const session = await getSessionContext();
  if (session.isSupervisory && session.readOnly) {
    return NextResponse.json(
      { error: "Read-only Admin Supervisory Mode: return to Admin to mutate tasks." },
      { status: 403 }
    );
  }
  const body = (await req.json().catch(() => ({}))) as {
    action?: "START" | "PROGRESS" | "COMPLETE";
    progressNote?: string;
    evidenceCountIncrement?: number;
  };
  if (!body.action || !["START", "PROGRESS", "COMPLETE"].includes(body.action)) {
    return NextResponse.json({ error: "action must be START, PROGRESS, or COMPLETE." }, { status: 400 });
  }

  const res = await updateGrievanceTaskProgress(session, decodeURIComponent(taskId).trim(), {
    action: body.action,
    progressNote: body.progressNote,
    evidenceCountIncrement: body.evidenceCountIncrement,
  });
  if (!res.ok) {
    return NextResponse.json(
      { error: res.error, blockingTasks: "blockingTasks" in res ? res.blockingTasks : undefined },
      { status: res.httpStatus }
    );
  }
  return NextResponse.json(res);
}
