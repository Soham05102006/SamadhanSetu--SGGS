import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  createLinkedGrievanceTask,
  getGrievanceWorkflowOverview,
  seedE3DemoScenario,
} from "@/lib/task-dependency-service";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const grievanceId = decodeURIComponent(id).trim().toUpperCase();
  const session = await getSessionContext();
  const res = await getGrievanceWorkflowOverview(session, grievanceId);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const grievanceId = decodeURIComponent(id).trim().toUpperCase();
  const session = await getSessionContext();
  if (session.isSupervisory && session.readOnly) {
    return NextResponse.json(
      { error: "Read-only Admin Supervisory Mode: return to Admin to modify tasks." },
      { status: 403 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    demoScenario?: "BURST_PIPE" | "LOOP_TEST";
    taskCode?: string;
    departmentId?: string;
    title?: string;
    description?: string;
    dueDate?: string;
    isRequired?: boolean;
    dependsOnTaskIds?: string[];
  };

  if (body.demoScenario === "BURST_PIPE" || body.demoScenario === "LOOP_TEST") {
    const demoRes = await seedE3DemoScenario(session, grievanceId, body.demoScenario);
    if (!demoRes.ok) {
      return NextResponse.json({ error: demoRes.error }, { status: demoRes.httpStatus });
    }
    const overview = await getGrievanceWorkflowOverview(session, grievanceId);
    return NextResponse.json({ ...demoRes, overview: overview.ok ? overview : null }, { status: 201 });
  }

  const res = await createLinkedGrievanceTask(session, grievanceId, {
    taskCode: body.taskCode,
    departmentId: body.departmentId ?? "",
    title: body.title ?? "",
    description: body.description,
    dueDate: body.dueDate,
    isRequired: body.isRequired,
    dependsOnTaskIds: body.dependsOnTaskIds,
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  const overview = await getGrievanceWorkflowOverview(session, grievanceId);
  return NextResponse.json({ ...res, overview: overview.ok ? overview : null }, { status: 201 });
}
