import { NextResponse } from "next/server";
import { getSessionContext, listDemoAccounts } from "@/lib/auth";
import { updateUserAssignments } from "@/lib/grievance-service";

export async function GET() {
  const session = await getSessionContext();
  if (session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden: explicit Admin role required." }, { status: 403 });
  }
  return NextResponse.json({ accounts: await listDemoAccounts() });
}

export async function PATCH(req: Request) {
  const session = await getSessionContext();
  const body = (await req.json()) as {
    userId?: string;
    role?: string;
    departmentIds?: string[];
    categoryIds?: string[];
  };

  if (!body.userId) {
    return NextResponse.json({ error: "userId is required" }, { status: 400 });
  }

  const res = await updateUserAssignments(session, {
    userId: body.userId,
    role: body.role,
    departmentIds: body.departmentIds ?? [],
    categoryIds: body.categoryIds ?? [],
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }

  return NextResponse.json({ ok: true, accounts: await listDemoAccounts() });
}

