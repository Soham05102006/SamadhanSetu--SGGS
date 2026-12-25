import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  createUserSessionRecord,
  getSessionContext,
  invalidateUserAuthCache,
  parseUserAgentMeta,
  resolveAccountSession,
  ROLE_LABELS,
} from "@/lib/auth";
import { getDb } from "@/lib/db";
import { recordSystemAuditEvent } from "@/lib/grievance-service";
import { verifyPasswordScrypt } from "@/lib/password-utils";
import { setCached } from "@/lib/server-cache";
import type { SessionContext, UserRole } from "@/lib/types";

const loginFailures = new Map<string, { count: number; resetAt: number }>();

function checkLoginRateLimit(key: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const entry = loginFailures.get(key);
  if (!entry || entry.resetAt <= now) return { allowed: true };
  if (entry.count >= 5) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { allowed: true };
}

function recordLoginFailure(key: string) {
  const now = Date.now();
  const entry = loginFailures.get(key);
  if (!entry || entry.resetAt <= now) {
    loginFailures.set(key, { count: 1, resetAt: now + 10 * 60_000 });
  } else {
    entry.count += 1;
  }
}

export async function GET() {
  const session = await getSessionContext();
  return NextResponse.json(
    {
      session,
      authenticated: Boolean(session.isAuthenticated),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function DELETE() {
  const session = await getSessionContext();
  if (session.userId && session.sessionId) {
    try {
      const db = await getDb();
      await db
        .prepare("UPDATE user_sessions SET status = 'REVOKED', revoked_at = ? WHERE session_id = ? AND user_id = ?")
        .run(new Date().toISOString(), session.sessionId, session.userId);
      invalidateUserAuthCache(session.userId, session.sessionId);
    } catch {
      // ignore session revocation cleanup error
    }
  }
  if (session.userId) {
    await recordSystemAuditEvent({
      module: "SECURITY_AUTH",
      targetId: session.userId,
      session,
      action: "SESSION_LOGOUT",
      reason: `${session.actorName} signed out`,
    });
  }

  const res = NextResponse.json({
    ok: true,
    authenticated: false,
    session: {
      userId: null,
      isAuthenticated: false,
      role: "CITIZEN" as const,
      actorName: "Guest User",
      departmentIds: [],
      categoryIds: [],
    },
  });
  res.cookies.delete("samadhan_session");
  return res;
}

export async function POST(req: Request) {
  const body = (await req.json()) as Partial<SessionContext> & {
    action?: "START_SUPERVISORY" | "EXIT_SUPERVISORY";
    targetUserId?: string;
    departmentId?: string;
    categoryId?: string;
    email?: string;
    password?: string;
    portalRole?: "CITIZEN" | "OFFICER" | "ADMIN";
  };

  if (body.action === "START_SUPERVISORY") {
    const current = await getSessionContext();
    const adminId = current.isSupervisory ? current.supervisoryAdminId : current.userId;
    const adminSession = adminId ? await resolveAccountSession(adminId) : null;
    if (!adminSession || adminSession.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: only Admin may start a supervisory portal session." },
        { status: 403 }
      );
    }

    let resolvedUserId = body.targetUserId;
    const db = await getDb();
    if (!resolvedUserId && body.departmentId) {
      const row = (await db
        .prepare(
          `SELECT u.user_id
           FROM users u
           JOIN staff_assignments sa ON sa.user_id = u.user_id
           WHERE sa.department_id = ? AND u.role = 'DEPT_OFFICER' AND u.is_active = 1
           LIMIT 1`
        )
        .get(body.departmentId.trim().toUpperCase())) as { user_id: string } | undefined;
      resolvedUserId = row?.user_id;
    } else if (!resolvedUserId && body.categoryId) {
      const catId = body.categoryId.trim().toUpperCase();
      const catRow = (await db
        .prepare(
          `SELECT u.user_id
           FROM users u
           JOIN staff_assignments sa ON sa.user_id = u.user_id
           WHERE sa.category_id = ? AND u.role = 'CATEGORY_OFFICER' AND u.is_active = 1
           LIMIT 1`
        )
        .get(catId)) as { user_id: string } | undefined;
      resolvedUserId = catRow?.user_id;

      if (!resolvedUserId) {
        const deptFallback = (await db
          .prepare(
            `SELECT u.user_id
             FROM categories c
             JOIN staff_assignments sa ON sa.department_id = c.responsible_department_id
             JOIN users u ON u.user_id = sa.user_id
             WHERE c.category_id = ? AND u.role = 'DEPT_OFFICER' AND u.is_active = 1
             LIMIT 1`
          )
          .get(catId)) as { user_id: string } | undefined;
        resolvedUserId = deptFallback?.user_id;
      }
    }

    const target = resolvedUserId ? await resolveAccountSession(resolvedUserId) : null;
    if (!target || (target.role !== "DEPT_OFFICER" && target.role !== "CATEGORY_OFFICER")) {
      return NextResponse.json(
        { error: "Target officer account not found for inspection." },
        { status: 404 }
      );
    }

    await recordSystemAuditEvent({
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
    const adminSession = adminId ? await resolveAccountSession(adminId) : null;
    if (!adminSession || adminSession.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (current.isSupervisory && current.userId) {
      await recordSystemAuditEvent({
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
  if (body.email !== undefined || body.password !== undefined) {
    const identifier = String(body.email ?? "").trim();
    const password = String(body.password ?? "");
    if (!identifier || !password) {
      return NextResponse.json(
        { error: "Email / User ID and password are required." },
        { status: 400 }
      );
    }

    const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const rateKey = `${identifier.toLowerCase()}:${clientIp}`;
    const rateCheck = checkLoginRateLimit(rateKey);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: `Too many failed login attempts. Try again in ${rateCheck.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    const db = await getDb();
    const userRow = (await db
      .prepare(
        `SELECT user_id, email_demo, full_name, role, is_active, password_hash, must_change_password, temp_password_expires_at
         FROM users
         WHERE (LOWER(email_demo) = LOWER(?) OR LOWER(user_id) = LOWER(?))
         LIMIT 1`
      )
      .get(identifier, identifier)) as
      | {
          user_id: string;
          email_demo: string;
          full_name: string;
          role: UserRole;
          is_active: number;
          password_hash?: string | null;
          must_change_password?: number;
          temp_password_expires_at?: string | null;
        }
      | undefined;

    if (!userRow || !userRow.is_active) {
      recordLoginFailure(rateKey);
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    if (body.portalRole === "CITIZEN" && userRow.role !== "CITIZEN") {
      return NextResponse.json(
        {
          error: `This account is a ${ROLE_LABELS[userRow.role] ?? userRow.role}. Please use the ${userRow.role === "ADMIN" ? "Admin Login" : "Officer Login"} tab.`,
        },
        { status: 403 }
      );
    }
    if (
      body.portalRole === "OFFICER" &&
      userRow.role !== "DEPT_OFFICER" &&
      userRow.role !== "CATEGORY_OFFICER"
    ) {
      return NextResponse.json(
        {
          error: `This account is ${ROLE_LABELS[userRow.role] ?? userRow.role}. Please switch to the ${userRow.role === "ADMIN" ? "Admin Login" : "Citizen Login"} tab.`,
        },
        { status: 403 }
      );
    }
    if (body.portalRole === "ADMIN" && userRow.role !== "ADMIN") {
      return NextResponse.json(
        {
          error: `Admin Login requires System Administrator credentials (this account is ${ROLE_LABELS[userRow.role] ?? userRow.role}).`,
        },
        { status: 403 }
      );
    }

    const storedHash = userRow.password_hash ? String(userRow.password_hash) : "";
    if (!storedHash || !verifyPasswordScrypt(password, storedHash)) {
      recordLoginFailure(rateKey);
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    if (
      userRow.must_change_password &&
      userRow.temp_password_expires_at &&
      Date.parse(userRow.temp_password_expires_at) <= Date.now()
    ) {
      return NextResponse.json(
        { error: "Your temporary password has expired. Please ask an administrator to reset your credentials." },
        { status: 403 }
      );
    }
    loginFailures.delete(rateKey);

    const normalizedRole = (
      String(userRow.role) === "DEPT_OPERATOR" ? "DEPT_OFFICER" : userRow.role
    ) as UserRole;
    if (normalizedRole === "CITIZEN") {
      nextSession = {
        userId: userRow.user_id,
        role: "CITIZEN",
        actorName: userRow.full_name,
        departmentId: null,
        categoryId: null,
        departmentIds: [],
        categoryIds: [],
      };
    } else {
      const assigns = await db
        .prepare("SELECT department_id, category_id FROM staff_assignments WHERE user_id = ?")
        .all<{ department_id: string | null; category_id: string | null }>(userRow.user_id);
      const departmentIds = assigns
        .map((a) => (a.department_id ? String(a.department_id) : null))
        .filter((v): v is string => Boolean(v));
      const categoryIds = assigns
        .map((a) => (a.category_id ? String(a.category_id) : null))
        .filter((v): v is string => Boolean(v));
      nextSession = {
        userId: userRow.user_id,
        role: normalizedRole,
        actorName: userRow.full_name,
        departmentId: departmentIds[0] ?? null,
        categoryId: categoryIds[0] ?? null,
        departmentIds,
        categoryIds,
        mustChangePassword: Boolean(userRow.must_change_password),
      };
    }
    setCached(`auth:session:${userRow.user_id}`, 300_000, nextSession);
  } else if (body.userId) {
    nextSession = await resolveAccountSession(body.userId);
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
      const db = await getDb();
      const nowIso = new Date().toISOString();
      const ua = req.headers.get("user-agent") ?? "";
      const forwardedFor = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "Local Session";

      if (body.email !== undefined || body.password !== undefined) {
        const sessionId = `SES-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
        const { browserLabel, deviceLabel } = parseUserAgentMeta(ua);
        nextSession.sessionId = sessionId;
        setCached(`auth:ses_status:${sessionId}`, 180_000, {
          session_id: sessionId,
          status: "ACTIVE",
          last_active_at: nowIso,
        });
        await Promise.all([
          db
            .prepare("UPDATE users SET last_login_at = ? WHERE user_id = ?")
            .run(nowIso, nextSession.userId),
          db
            .prepare(
              `INSERT INTO user_sessions (
                session_id, user_id, user_agent, browser_label, device_label, ip_hint,
                status, created_at, last_active_at
              ) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`
            )
            .run(
              sessionId,
              nextSession.userId,
              ua.slice(0, 300),
              browserLabel,
              deviceLabel,
              forwardedFor.slice(0, 64),
              nowIso,
              nowIso
            ),
        ]);
      } else {
        const [, sid] = await Promise.all([
          db
            .prepare("UPDATE users SET last_login_at = ? WHERE user_id = ?")
            .run(nowIso, nextSession.userId),
          createUserSessionRecord(nextSession.userId, ua, forwardedFor),
        ]);
        nextSession.sessionId = sid;
        setCached(`auth:ses_status:${sid}`, 180_000, {
          session_id: sid,
          status: "ACTIVE",
          last_active_at: nowIso,
        });
      }
    } catch {
      // ignore non-critical login timestamp error
    }
    void recordSystemAuditEvent({
      module: "SECURITY_AUTH",
      targetId: nextSession.userId,
      session: nextSession,
      action: "SESSION_LOGIN_SWITCH",
      reason: `Authenticated demo session switched to ${nextSession.actorName} (${nextSession.role})`,
      details: { role: nextSession.role, sessionId: nextSession.sessionId ?? null },
    }).catch(() => {});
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
