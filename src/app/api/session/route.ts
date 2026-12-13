import { NextResponse } from "next/server";
import { getSessionContext, resolveAccountSession, ROLE_LABELS } from "@/lib/auth";
import type { SessionContext, UserRole } from "@/lib/types";

export async function GET() {
  const session = await getSessionContext();
  return NextResponse.json({ session });
}

export async function POST(req: Request) {
  const body = (await req.json()) as Partial<SessionContext>;

  let nextSession: SessionContext | null = null;
  if (body.userId) {
    nextSession = resolveAccountSession(body.userId);
    if (!nextSession) {
      return NextResponse.json({ error: "Demo account not found" }, { status: 404 });
    }
  } else {
    const role = (body.role ?? "CITIZEN") as UserRole;
    if (!(role in ROLE_LABELS)) {
      return NextResponse.json({ error: "Invalid role" }, { status: 400 });
    }
    const deptIds = body.departmentIds?.length
      ? body.departmentIds
      : body.departmentId
        ? [body.departmentId]
        : [];
    const catIds = body.categoryIds?.length
      ? body.categoryIds
      : body.categoryId
        ? [body.categoryId]
        : [];
    nextSession = {
      userId: null,
      role,
      actorName: body.actorName?.trim() || `${ROLE_LABELS[role]} (Demo)`,
      departmentId: deptIds[0] ?? null,
      categoryId: catIds[0] ?? null,
      departmentIds: deptIds,
      categoryIds: catIds,
    };
  }

  const res = NextResponse.json({ session: nextSession });
  res.cookies.set("samadhan_session", JSON.stringify(nextSession), {
    path: "/",
    httpOnly: false,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}
