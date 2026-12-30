import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  assignLinkedTaskToStaff,
  getTaskDetail,
  updateGrievanceTaskProgress,
  type TaskProgressAction,
} from "@/lib/task-dependency-service";

export const dynamic = "force-dynamic";

const ALLOWED_ACTIONS = new Set<TaskProgressAction>([
  "START",
  "PROGRESS",
  "SUBMIT_FOR_APPROVAL",
  "APPROVE_COMPLETION",
  "RETURN_FOR_CORRECTION",
  "CANCEL",
  "OVERRIDE_UNBLOCK",
  "COMPLETE",
]);

export async function GET(
  _req: Request,
  context: { params: Promise<{ taskId: string }> }
) {
  const { taskId } = await context.params;
  const session = await getSessionContext();
  const res = await getTaskDetail(session, decodeURIComponent(taskId).trim());
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ taskId: string }> }
) {
  const { taskId } = await context.params;
  const cleanTaskId = decodeURIComponent(taskId).trim();
  const session = await getSessionContext();
  if (session.isSupervisory && session.readOnly) {
    return NextResponse.json(
      { error: "Read-only Admin Supervisory Mode: return to Admin to mutate tasks." },
      { status: 403 }
    );
  }
  const body = (await req.json().catch(() => ({}))) as {
    action?: TaskProgressAction | "ASSIGN_STAFF";
    progressNote?: string;
    completionRemarks?: string;
    reason?: string;
    evidenceCountIncrement?: number;
    assignedStaffUserId?: string;
    dueDate?: string;
    instructions?: string;
  };

  if (body.action === "ASSIGN_STAFF") {
    const res = await assignLinkedTaskToStaff(session, cleanTaskId, {
      assignedStaffUserId: body.assignedStaffUserId ?? "",
      dueDate: body.dueDate,
      instructions: body.instructions,
    });
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.httpStatus });
    }
    return NextResponse.json(res);
  }

  if (!body.action || !ALLOWED_ACTIONS.has(body.action)) {
    return NextResponse.json(
      {
        error:
          "action must be START, PROGRESS, SUBMIT_FOR_APPROVAL, APPROVE_COMPLETION, RETURN_FOR_CORRECTION, CANCEL, OVERRIDE_UNBLOCK, COMPLETE, or ASSIGN_STAFF.",
      },
      { status: 400 }
    );
  }

  const res = await updateGrievanceTaskProgress(session, cleanTaskId, {
    action: body.action,
    progressNote: body.progressNote,
    completionRemarks: body.completionRemarks,
    reason: body.reason,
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
