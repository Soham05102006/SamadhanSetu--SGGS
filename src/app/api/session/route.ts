import crypto from "node:crypto";
import { after, NextResponse } from "next/server";
import {
  getSessionContext,
  getSessionCookieOptions,
  getSessionTiming,
  invalidateUserAuthCache,
  parseUserAgentMeta,
  resolveAccountSession,
  ROLE_LABELS,
  signSessionCookie,
  touchSessionActivity,
} from "@/lib/auth";
import { getDb } from "@/lib/db";
import { isDemoCredentialsDisabled, isSeededDemoAccount } from "@/lib/demo-credentials";
import { recordSystemAuditEvent } from "@/lib/grievance-service";
import {
  createMfaChallengeToken,
  getUserMfaStatus,
  isPrivilegedMfaEnforced,
  isPrivilegedRole,
} from "@/lib/mfa-service";
import { verifyPasswordScryptAsync } from "@/lib/password-utils";
import { setCached } from "@/lib/server-cache";
import {
  checkDistributedCounter,
  consumeDistributedRateLimit,
  markSharedSessionRevoked,
  resetDistributedRateLimit,
} from "@/lib/shared-state";
import type { SessionContext, UserRole } from "@/lib/types";

const LOGIN_MAX_FAILURES = 5;
const LOGIN_WINDOW_MS = 10 * 60_000;

export async function GET(req: Request) {
  const cookieHeader = req.headers.get("cookie") || "";
  const hadSessionCookie = /(?:^|;\s*)samadhan_session=/.test(cookieHeader);
  const session = await getSessionContext();

  if (!session.isAuthenticated) {
    const res = NextResponse.json(
      {
        session,
        authenticated: false,
        expired: hadSessionCookie,
        expiredReason: hadSessionCookie ? "inactivity" : null,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
    if (hadSessionCookie) {
      res.cookies.set("samadhan_session", "", getSessionCookieOptions(req, 0));
    }
    return res;
  }

  const timing =
    session.sessionId && session.userId
      ? await getSessionTiming(session.sessionId, session.userId)
      : null;

  return NextResponse.json(
    {
      session,
      authenticated: true,
      expired: false,
      idleExpiresAt: timing?.idleExpiresAt ?? null,
      maxExpiresAt: timing?.maxExpiresAt ?? null,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function DELETE(req: Request) {
  const session = await getSessionContext();
  if (session.userId && session.sessionId) {
    try {
      const db = await getDb();
      await db
        .prepare("UPDATE user_sessions SET status = 'REVOKED', revoked_at = ? WHERE session_id = ? AND user_id = ?")
        .run(new Date().toISOString(), session.sessionId, session.userId);
      await markSharedSessionRevoked(session.sessionId).catch(() => {});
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
  res.cookies.set("samadhan_session", "", getSessionCookieOptions(req, 0));
  return res;
}

export async function POST(req: Request) {
  const body = (await req.json()) as Partial<SessionContext> & {
    action?: "START_SUPERVISORY" | "EXIT_SUPERVISORY" | "TOUCH_ACTIVITY";
    targetUserId?: string;
    departmentId?: string;
    categoryId?: string;
    email?: string;
    password?: string;
    portalRole?: "CITIZEN" | "OFFICER" | "ADMIN";
  };

  if (body.action === "TOUCH_ACTIVITY") {
    const current = await getSessionContext();
    if (!current.isAuthenticated || !current.userId || !current.sessionId) {
      const res = NextResponse.json(
        { ok: false, authenticated: false, expired: true, reason: "inactivity" },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
      res.cookies.set("samadhan_session", "", getSessionCookieOptions(req, 0));
      return res;
    }
    const touched = await touchSessionActivity(current.sessionId, current.userId);
    if (!touched.ok) {
      if (touched.reason === "store_error") {
        return NextResponse.json(
          { ok: false, error: "Temporary session store error. Please retry." },
          { status: 503, headers: { "Cache-Control": "no-store" } }
        );
      }
      const res = NextResponse.json(
        { ok: false, authenticated: false, expired: true, reason: touched.reason ?? "inactivity" },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
      res.cookies.set("samadhan_session", "", getSessionCookieOptions(req, 0));
      return res;
    }
    const res = NextResponse.json(
      {
        ok: true,
        authenticated: true,
        idleExpiresAt: touched.idleExpiresAt ?? null,
        maxExpiresAt: touched.maxExpiresAt ?? null,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
    const remainingSec = touched.maxExpiresAt
      ? Math.max(60, Math.floor((touched.maxExpiresAt - Date.now()) / 1000))
      : undefined;
    res.cookies.set(
      "samadhan_session",
      signSessionCookie({
        userId: current.userId,
        sessionId: current.sessionId,
        role: current.role,
        mustChangePassword: Boolean(current.mustChangePassword),
        ...(current.mfaVerified === true ? { mfaVerified: true } : {}),
      }),
      getSessionCookieOptions(req, remainingSec)
    );
    return res;
  }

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
      signSessionCookie({ userId: adminSession.userId, supervisoryTargetUserId: target.userId }),
      getSessionCookieOptions(req, 60 * 60 * 8)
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
    res.cookies.set(
      "samadhan_session",
      signSessionCookie({ userId: adminSession.userId }),
      getSessionCookieOptions(req)
    );
    return res;
  }

  let nextSession: SessionContext | null = null;
  if (body.email !== undefined || body.password !== undefined) {
    const identifier = String(body.email ?? "")
      .replace(/[\u200B-\u200D\uFEFF]/g, "")
      .trim();
    const password = String(body.password ?? "");
    if (!identifier || !password) {
      return NextResponse.json(
        { error: "Email / User ID and password are required." },
        { status: 400 }
      );
    }

    const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const rateKey = `login:${identifier.toLowerCase()}:${clientIp}`;
    const rateCheck = await checkDistributedCounter({
      key: rateKey,
      limit: LOGIN_MAX_FAILURES,
      failClosed: true,
    });
    if (!rateCheck.allowed) {
      const isOutage = rateCheck.backend === "fail-closed";
      return NextResponse.json(
        {
          error: isOutage
            ? "Authentication rate-limit check temporarily unavailable. Please retry in a moment."
            : `Too many failed login attempts. Try again in ${rateCheck.retryAfterSec}s.`,
        },
        { status: isOutage ? 503 : 429 }
      );
    }

    const tLogin0 = performance.now();
    const db = await getDb();
    // Single round-trip: fetch user + staff_assignments together
    const tDb0 = performance.now();
    const userRow = (await db
      .prepare(
        `SELECT u.user_id, u.email_demo, u.full_name, u.role, u.is_active,
                u.password_hash, u.must_change_password, u.temp_password_expires_at,
                COALESCE(
                  json_agg(
                    json_build_object('department_id', sa.department_id, 'category_id', sa.category_id)
                  ) FILTER (WHERE sa.user_id IS NOT NULL),
                  '[]'::json
                ) AS assignments_json
         FROM users u
         LEFT JOIN staff_assignments sa ON sa.user_id = u.user_id
         WHERE (LOWER(u.email_demo) = LOWER(?) OR LOWER(u.user_id) = LOWER(?))
         GROUP BY u.user_id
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
          assignments_json?: Array<{ department_id: string | null; category_id: string | null }> | string;
        }
      | undefined;

    if (!userRow || !userRow.is_active) {
      await consumeDistributedRateLimit({
        key: rateKey,
        limit: LOGIN_MAX_FAILURES,
        windowMs: LOGIN_WINDOW_MS,
        failClosed: true,
      });
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    if (isDemoCredentialsDisabled() && isSeededDemoAccount(userRow.user_id)) {
      return NextResponse.json(
        { error: "Demo credentials are disabled in production." },
        { status: 401 }
      );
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

    const tDbMs = Math.round(performance.now() - tDb0);
    const tScrypt0 = performance.now();
    const storedHash = userRow.password_hash ? String(userRow.password_hash) : "";
    if (!storedHash || !(await verifyPasswordScryptAsync(password, storedHash))) {
      await consumeDistributedRateLimit({
        key: rateKey,
        limit: LOGIN_MAX_FAILURES,
        windowMs: LOGIN_WINDOW_MS,
        failClosed: true,
      });
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }
    const tScryptMs = Math.round(performance.now() - tScrypt0);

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
    await resetDistributedRateLimit(rateKey);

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
      const assigns = Array.isArray(userRow.assignments_json)
        ? userRow.assignments_json
        : typeof userRow.assignments_json === "string"
          ? (JSON.parse(userRow.assignments_json) as Array<{
              department_id: string | null;
              category_id: string | null;
            }>)
          : [];
      const departmentIds = Array.from(
        new Set(
          assigns
            .map((a) => (a.department_id ? String(a.department_id) : null))
            .filter((v): v is string => Boolean(v))
        )
      );
      const categoryIds = Array.from(
        new Set(
          assigns
            .map((a) => (a.category_id ? String(a.category_id) : null))
            .filter((v): v is string => Boolean(v))
        )
      );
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

    if (isPrivilegedMfaEnforced() && isPrivilegedRole(normalizedRole)) {
      const mfaStatus = await getUserMfaStatus(userRow.user_id);
      const challengeToken = createMfaChallengeToken(userRow.user_id, normalizedRole);
      return NextResponse.json({
        ok: true,
        mfaRequired: true,
        mfaEnrolled: mfaStatus.enrolled,
        challengeToken,
        userId: userRow.user_id,
        role: normalizedRole,
      });
    }
  } else if (body.userId) {
    return NextResponse.json(
      { error: "Password authentication is required. Sign-in with userId alone is disabled." },
      { status: 403 }
    );
  } else {
    if (process.env.ALLOW_DEMO_USERID_SWITCH !== "true" && process.env.NODE_ENV === "production") {
      return NextResponse.json(
        { error: "Password authentication is required." },
        { status: 403 }
      );
    }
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
      actorName: body.actorName?.trim() || `${ROLE_LABELS[role]}`,
      departmentId: deptIds[0] ?? null,
      categoryId: catIds[0] ?? null,
      departmentIds: deptIds,
      categoryIds: catIds,
    };
  }

  if (nextSession.userId) {
    const nowIso = new Date().toISOString();
    const ua = req.headers.get("user-agent") ?? "";
    const forwardedFor = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "Local Session";
    const sessionId = `SES-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
    const { browserLabel, deviceLabel } = parseUserAgentMeta(ua);
    nextSession.sessionId = sessionId;

    try {
      const db = await getDb();
      // Persist session BEFORE populating cache or issuing cookie (Priority 1 consistency)
      await db
        .prepare(
          `WITH upd AS (
             UPDATE users SET last_login_at = ? WHERE user_id = ?
           )
           INSERT INTO user_sessions (
             session_id, user_id, user_agent, browser_label, device_label, ip_hint,
             status, created_at, last_active_at
           ) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`
        )
        .run(
          nowIso,
          nextSession.userId,
          sessionId,
          nextSession.userId,
          ua.slice(0, 300),
          browserLabel,
          deviceLabel,
          forwardedFor.slice(0, 64),
          nowIso,
          nowIso
        );
    } catch {
      return NextResponse.json(
        { error: "Unable to establish session right now. Please try again." },
        { status: 503 }
      );
    }
    after(() => {
      void recordSystemAuditEvent({
        module: "SECURITY_AUTH",
        targetId: nextSession.userId ?? "",
        session: nextSession,
        action: "SESSION_LOGIN_SWITCH",
        reason: `Authenticated session for ${nextSession.actorName} (${nextSession.role})`,
        details: { role: nextSession.role, sessionId: nextSession.sessionId ?? null },
      }).catch(() => {});
    });
  }

  const res = NextResponse.json({ session: nextSession });
  res.cookies.set(
    "samadhan_session",
    signSessionCookie({
      userId: nextSession.userId,
      sessionId: nextSession.sessionId ?? null,
      role: nextSession.role,
      mustChangePassword: Boolean(nextSession.mustChangePassword),
    }),
    getSessionCookieOptions(req)
  );
  return res;
}
