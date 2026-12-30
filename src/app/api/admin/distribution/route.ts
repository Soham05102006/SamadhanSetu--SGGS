import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  autoAssignGrievanceOfficer,
  getDistributionDashboardMetrics,
  runSlaEscalations,
} from "@/lib/grievance-distribution-service";

export async function GET() {
  const session = await getSessionContext();
  const res = await getDistributionDashboardMetrics(session);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  if (session.role !== "ADMIN" && session.role !== "DEPT_OFFICER") {
    return NextResponse.json({ error: "Forbidden: Admin or Department Officer required." }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    action?: "AUTO_ASSIGN" | "RUN_ESCALATIONS";
    grievanceId?: string;
    departmentId?: string;
    priority?: string;
  };

  if (body.action === "RUN_ESCALATIONS") {
    if (session.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden: Admin role required to run global escalations." }, { status: 403 });
    }
    const res = await runSlaEscalations(session.actorName || session.userId || "Admin");
    return NextResponse.json(res);
  }

  if (body.action === "AUTO_ASSIGN") {
    if (!body.grievanceId || !body.departmentId) {
      return NextResponse.json({ error: "grievanceId and departmentId are required." }, { status: 400 });
    }
    const res = await autoAssignGrievanceOfficer(body.grievanceId, body.departmentId, {
      priority: body.priority,
      actorId: session.userId || "ADMIN",
    });
    if (!res.ok) {
      return NextResponse.json(res, { status: 409 });
    }
    return NextResponse.json(res);
  }

  return NextResponse.json({ error: "Invalid action. Use AUTO_ASSIGN or RUN_ESCALATIONS." }, { status: 400 });
}
