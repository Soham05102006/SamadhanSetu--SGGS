import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { unlockEligibleDependentTasks } from "@/lib/task-dependency-service";

export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  context: { params: Promise<{ taskId: string }> }
) {
  const { taskId } = await context.params;
  const session = await getSessionContext();
  if (session.isSupervisory && session.readOnly) {
    return NextResponse.json(
      { error: "Read-only Admin Supervisory Mode: return to Admin to unlock tasks." },
      { status: 403 }
    );
  }
  const res = await unlockEligibleDependentTasks(session, decodeURIComponent(taskId).trim());
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
