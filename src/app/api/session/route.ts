import { NextResponse } from "next/server";
import {
  createUserSessionRecord,
  getSessionContext,
  resolveAccountSession,
  ROLE_LABELS,
} from "@/lib/auth";
import { recordSystemAuditEvent } from "@/lib/grievance-service";
import type { SessionContext, UserRole } from "@/lib/types";

export async function GET() {
  const session = await getSessionContext();
  return NextResponse.json({ session });
}

export async function POST(req: Request) {
  const body = (await req.json()) as Partial<SessionContext> & {
    action?: "START_SUPERVISORY" | "EXIT_SUPERVISORY";
    targetUserId?: string;
  };

  if (body.action === "START_SUPERVISORY") {
    const current = await getSessionContext();
    const adminId = current.isSupervisory ? current.supervisoryAdminId : current.userId;
    const adminSession = adminId ? resolveAccountSession(adminId) : null;
    if (!adminSession || adminSession.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Admin may start a supervisory portal session." },
        { status: 403 }
      );
    }
    const target = body.targetUserId ? resolveAccountSession(body.targetUserId) : null;
    if (!target || (target.role !== "DEPT_OFFICER" && target.role !== "CATEGORY_OFFICER")) {
      return NextResponse.json(
        { error: "Target officer account not found." },
        { status: 404 }
      );
    }

    recordSystemAuditEvent({
      module: "PORTAL_SUPERVISION",
      targetId: target.userId ?? "",
      session: adminSession,
      action: "SUPERVISORY_PORTAL_OPENED",
      reason: `Admin ${adminSession.actorName} opened read-only supervisory portal for ${target.actorName} (${target.role})`,
      details: { targetUserId: target.userId, targetRole: target.role, readOnly: true },
    });

    const supSession: SessionContext = {
      ...target,
      isSupervisory: true,
      supervisoryAdminId: adminSession.userId,
      supervisoryAdminName: adminSession.actorName,
      readOnly: true,
    };

    const res = NextResponse.json({ session: supSession });
    res.cookies.set(
      "samadhan_session",
      JSON.stringify({ userId: adminSession.userId, supervisoryTargetUserId: target.userId }),
      {
        path: "/",
        httpOnly: false,
        sameSite: "lax",
        maxAge: 60 * 60 * 8,
      }
    );
    return res;
  }

  if (body.action === "EXIT_SUPERVISORY") {
    const current = await getSessionContext();
    const adminId = current.isSupervisory ? current.supervisoryAdminId : current.userId;
    const adminSession = adminId ? resolveAccountSession(adminId) : null;
    if (!adminSession || adminSession.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (current.isSupervisory && current.userId) {
      recordSystemAuditEvent({
        module: "PORTAL_SUPERVISION",
        targetId: current.userId,
        session: adminSession,
        action: "SUPERVISORY_PORTAL_CLOSED",
        reason: `Admin exited supervisory portal for ${current.userId}`,
      });
    }

    const res = NextResponse.json({ session: adminSession });
    res.cookies.set("samadhan_session", JSON.stringify({ userId: adminSession.userId }), {
      path: "/",
      httpOnly: false,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  }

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

  if (nextSession.userId) {
    try {
      const { getDb } = await import("@/lib/db");
      getDb()
        .prepare("UPDATE users SET last_login_at = ? WHERE user_id = ?")
        .run(new Date().toISOString(), nextSession.userId);

      const ua = req.headers.get("user-agent") ?? "";
      const forwardedFor = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "Local Session";
      nextSession.sessionId = createUserSessionRecord(nextSession.userId, ua, forwardedFor);
    } catch {
      // ignore non-critical login timestamp error
    }
    recordSystemAuditEvent({
      module: "SECURITY_AUTH",
      targetId: nextSession.userId,
      session: nextSession,
      action: "SESSION_LOGIN_SWITCH",
      reason: `Authenticated demo session switched to ${nextSession.actorName} (${nextSession.role})`,
      details: { role: nextSession.role, sessionId: nextSession.sessionId ?? null },
    });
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
