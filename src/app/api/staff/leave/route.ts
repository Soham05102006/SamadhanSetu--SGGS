import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  cancelLeaveRequest,
  listLeaveAndReassignments,
  submitLeaveRequest,
} from "@/lib/leave-service";

export async function GET(req: Request) {
  const session = await getSessionContext();
  if (
    session.role !== "DEPT_OFFICER" &&
    session.role !== "CATEGORY_OFFICER" &&
    session.role !== "DEPT_STAFF"
  ) {
    return NextResponse.json(
      { error: "Forbidden: Departmental, Grievance Officer, or Department Staff role required." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const res = await listLeaveAndReassignments(session, {
    status: searchParams.get("status") ?? undefined,
    leaveType: searchParams.get("leaveType") ?? undefined,
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const upcomingApproved = res.leaveRequests.filter(
    (l) => l.status === "Approved" && l.end_date >= todayIso
  );

  // Calculate approved leave days used in the current year against a 24-day annual quota
  const currentYear = todayIso.slice(0, 4);
  const approvedDaysUsed = res.leaveRequests
    .filter((l) => l.status === "Approved" && l.start_date.startsWith(currentYear))
    .reduce((acc, l) => {
      const start = new Date(`${l.start_date}T00:00:00Z`).getTime();
      const end = new Date(`${l.end_date}T00:00:00Z`).getTime();
      if (Number.isNaN(start) || Number.isNaN(end) || end < start) return acc;
      return acc + Math.floor((end - start) / 86400000) + 1;
    }, 0);

  return NextResponse.json({
    ok: true,
    summary: {
      ...res.summary,
      annualQuota: 24,
      approvedDaysUsed,
      leaveBalance: Math.max(0, 24 - approvedDaysUsed),
      upcomingApprovedCount: upcomingApproved.length,
    },
    upcomingApproved,
    leaveRequests: res.leaveRequests,
  });
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  if (
    session.role !== "DEPT_OFFICER" &&
    session.role !== "CATEGORY_OFFICER" &&
    session.role !== "DEPT_STAFF"
  ) {
    return NextResponse.json(
      { error: "Forbidden: Departmental, Grievance Officer, or Department Staff role required." },
      { status: 403 }
    );
  }

  const body = (await req.json()) as {
    leaveType?: string;
    startDate?: string;
    endDate?: string;
    reason?: string;
  };

  // Never allow officers to submit leave on behalf of another user
  const res = await submitLeaveRequest(session, {
    leaveType: body.leaveType ?? "Annual",
    startDate: body.startDate ?? "",
    endDate: body.endDate ?? "",
    reason: body.reason ?? "",
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res, { status: 201 });
}

export async function PATCH(req: Request) {
  const session = await getSessionContext();
  if (
    session.role !== "DEPT_OFFICER" &&
    session.role !== "CATEGORY_OFFICER" &&
    session.role !== "DEPT_STAFF"
  ) {
    return NextResponse.json(
      { error: "Forbidden: Departmental, Grievance Officer, or Department Staff role required." },
      { status: 403 }
    );
  }

  const body = (await req.json()) as { leaveId?: string; action?: string };
  if (!body.leaveId?.trim() || body.action !== "CANCEL") {
    return NextResponse.json(
      { error: "leaveId and action='CANCEL' are required." },
      { status: 400 }
    );
  }

  const res = await cancelLeaveRequest(session, body.leaveId.trim());
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
