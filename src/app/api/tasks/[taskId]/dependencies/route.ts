import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { addTaskDependency, getTaskDetail } from "@/lib/task-dependency-service";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ taskId: string }> }
) {
  const { taskId } = await context.params;
  const session = await getSessionContext();
  const detail = await getTaskDetail(session, decodeURIComponent(taskId).trim());
  if (!detail.ok) {
    return NextResponse.json({ error: detail.error }, { status: detail.httpStatus });
  }
  return NextResponse.json(
    {
      ok: true,
      taskId: detail.task.task_id,
      status: detail.task.status,
      blockedBy: detail.task.blockedBy,
      unlocks: detail.task.unlocks,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(
  req: Request,
  context: { params: Promise<{ taskId: string }> }
) {
  const { taskId } = await context.params;
  const session = await getSessionContext();
  if (session.isSupervisory && session.readOnly) {
    return NextResponse.json(
      { error: "Read-only Admin Supervisory Mode: return to Admin to add dependencies." },
      { status: 403 }
    );
  }
  const body = (await req.json().catch(() => ({}))) as {
    dependsOnTaskId?: string;
    dependencyType?: string;
  };
  const res = await addTaskDependency(session, decodeURIComponent(taskId).trim(), {
    dependsOnTaskId: body.dependsOnTaskId ?? "",
    dependencyType: body.dependencyType,
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res, { status: 201 });
}
