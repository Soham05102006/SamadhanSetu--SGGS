import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  assignTaskToDepartmentStaff,
  getFieldStaffNotifications,
  listAssignableDepartmentStaff,
  listStaffTasks,
} from "@/lib/field-staff-service";
import type { PriorityLevel } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);
  const action = searchParams.get("action");

  if (action === "notifications") {
    const res = await getFieldStaffNotifications(session);
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.httpStatus });
    return NextResponse.json(res);
  }

  if (action === "assignable-staff") {
    const departmentId = searchParams.get("departmentId")?.trim() || session.departmentIds?.[0] || "";
    if (!departmentId) {
      return NextResponse.json({ error: "departmentId is required." }, { status: 400 });
    }
    const res = await listAssignableDepartmentStaff(
      session,
      departmentId,
      searchParams.get("dueDate") ?? undefined
    );
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.httpStatus });
    return NextResponse.json(res);
  }

  const res = await listStaffTasks(session, {
    status: searchParams.get("status") ?? undefined,
    priority: searchParams.get("priority") ?? undefined,
    grievanceId: searchParams.get("grievanceId") ?? undefined,
    search: searchParams.get("search") ?? undefined,
    dateFrom: searchParams.get("dateFrom") ?? undefined,
    dateTo: searchParams.get("dateTo") ?? undefined,
    includeEvidence: searchParams.get("includeEvidence") === "true",
    page: Number(searchParams.get("page") ?? 1),
    pageSize: Number(searchParams.get("pageSize") ?? 25),
  });
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  return NextResponse.json(res);
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  const origin = new URL(req.url).origin;
  const body = (await req.json().catch(() => ({}))) as {
    grievanceId?: string;
    assignedStaffUserId?: string;
    title?: string;
    instructions?: string;
    priority?: PriorityLevel;
    taskDate?: string;
    dueDate?: string;
    dueTime?: string;
  };

  if (!body.grievanceId || !body.assignedStaffUserId) {
    return NextResponse.json(
      { error: "grievanceId and assignedStaffUserId are required." },
      { status: 400 }
    );
  }

  const res = await assignTaskToDepartmentStaff(session, {
    grievanceId: body.grievanceId,
    assignedStaffUserId: body.assignedStaffUserId,
    title: body.title,
    instructions: body.instructions,
    priority: body.priority,
    taskDate: body.taskDate,
    dueDate: body.dueDate,
    dueTime: body.dueTime,
    requestOrigin: origin,
  });
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  return NextResponse.json(res, { status: 201 });
}
