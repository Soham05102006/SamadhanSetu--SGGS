import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  listLeaveAndReassignments,
  reassignComplaintsBulk,
  reviewLeaveRequest,
  submitLeaveRequest,
  suggestEligibleReplacements,
} from "@/lib/leave-service";

export async function GET(req: Request) {
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);
  const suggestForOfficerId = searchParams.get("suggestForOfficerId");

  if (suggestForOfficerId) {
    const sug = await suggestEligibleReplacements(session, suggestForOfficerId);
    if (!sug.ok) {
      return NextResponse.json({ error: sug.error }, { status: sug.httpStatus });
    }
    return NextResponse.json(sug);
  }

  const res = await listLeaveAndReassignments(session, {
    status: searchParams.get("status") ?? undefined,
    officerId: searchParams.get("officerId") ?? undefined,
    departmentId: searchParams.get("departmentId") ?? undefined,
    leaveType: searchParams.get("leaveType") ?? undefined,
    dateFrom: searchParams.get("dateFrom") ?? undefined,
    dateTo: searchParams.get("dateTo") ?? undefined,
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  const body = (await req.json()) as {
    officerUserId?: string;
    leaveType?: string;
    startDate?: string;
    endDate?: string;
    reason?: string;
  };
  const res = await submitLeaveRequest(session, {
    officerUserId: body.officerUserId,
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
  const body = (await req.json()) as {
    action?: "REVIEW_LEAVE" | "REASSIGN_COMPLAINTS";
    leaveId?: string;
    decision?: "Approved" | "Rejected";
    adminRemarks?: string;
    replacementUserId?: string;
    reassignOpenCases?: boolean;
    grievanceIds?: string[];
    toUserId?: string;
    toDepartmentId?: string;
    requestId?: string;
    reason?: string;
  };

  if (body.action === "REVIEW_LEAVE") {
    const res = await reviewLeaveRequest(session, {
      leaveId: body.leaveId ?? "",
      decision: body.decision === "Rejected" ? "Rejected" : "Approved",
      adminRemarks: body.adminRemarks,
      replacementUserId: body.replacementUserId,
      reassignOpenCases: Boolean(body.reassignOpenCases),
    });
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.httpStatus });
    }
    return NextResponse.json(res);
  }

  if (body.action === "REASSIGN_COMPLAINTS") {
    const res = await reassignComplaintsBulk(session, {
      grievanceIds: body.grievanceIds ?? [],
      toUserId: body.toUserId ?? "",
      toDepartmentId: body.toDepartmentId,
      leaveId: body.leaveId,
      requestId: body.requestId,
      reason: body.reason ?? "",
    });
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.httpStatus });
    }
    return NextResponse.json(res);
  }

  return NextResponse.json({ error: "Invalid leave/reassignment action." }, { status: 400 });
}
