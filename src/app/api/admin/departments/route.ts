import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  createDepartment,
  deleteDepartmentSafe,
  listDepartmentsWithStats,
  updateDepartment,
} from "@/lib/org-config-service";

export async function GET() {
  const session = await getSessionContext();
  const res = listDepartmentsWithStats(session);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  const body = (await req.json()) as Parameters<typeof createDepartment>[1];
  const res = createDepartment(session, body);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res, { status: 201 });
}

export async function PATCH(req: Request) {
  const session = await getSessionContext();
  const body = (await req.json()) as Parameters<typeof updateDepartment>[1];
  const res = updateDepartment(session, body);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

export async function DELETE(req: Request) {
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);
  const departmentId = searchParams.get("departmentId") ?? "";
  if (!departmentId) {
    return NextResponse.json({ error: "departmentId is required." }, { status: 400 });
  }
  const res = deleteDepartmentSafe(session, departmentId);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
