import crypto from "node:crypto";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { getDb } from "./db";
import { getCachedAsync, invalidateCache } from "./server-cache";
import { checkSharedSessionRevoked, isSharedRedisConfigured } from "./shared-state";
import { isPrivilegedMfaEnforced, isPrivilegedRole } from "./mfa-service";
import type { OfficerPermissions, SessionContext, UserAccountRecord, UserRole } from "./types";

export function parseUserAgentMeta(ua: string): {
  browserLabel: string;
  deviceLabel: string;
} {
  const s = ua || "";
  let browserLabel = "Web Browser";
  if (/Edg\//i.test(s)) browserLabel = "Microsoft Edge";
  else if (/OPR\//i.test(s) || /Opera/i.test(s)) browserLabel = "Opera";
  else if (/Chrome\//i.test(s) && !/Chromium/i.test(s)) browserLabel = "Google Chrome";
  else if (/Firefox\//i.test(s)) browserLabel = "Mozilla Firefox";
  else if (/Safari\//i.test(s) && !/Chrome\//i.test(s)) browserLabel = "Apple Safari";
  else if (/node|undici|PowerShell|curl/i.test(s)) browserLabel = "API / CLI Client";

  let deviceLabel = "Desktop / Web";
  if (/Android/i.test(s)) deviceLabel = "Android Device";
  else if (/iPhone|iPad|iPod/i.test(s)) deviceLabel = "Apple iOS";
  else if (/Windows NT/i.test(s)) deviceLabel = "Windows Desktop";
  else if (/Macintosh|Mac OS X/i.test(s)) deviceLabel = "macOS Desktop";
  else if (/Linux/i.test(s)) deviceLabel = "Linux Desktop";

  return { browserLabel, deviceLabel };
}

export async function createUserSessionRecord(
  userId: string,
  userAgent: string,
  ipHint = "Local Session"
): Promise<string> {
  const db = await getDb();
  const sessionId = `SES-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
  const now = new Date().toISOString();
  const { browserLabel, deviceLabel } = parseUserAgentMeta(userAgent);
  await db
    .prepare(
      `INSERT INTO user_sessions (
        session_id, user_id, user_agent, browser_label, device_label, ip_hint,
        status, created_at, last_active_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`
    )
    .run(
      sessionId,
      userId,
      userAgent.slice(0, 300),
      browserLabel,
      deviceLabel,
      ipHint.slice(0, 64),
      now,
      now
    );
  return sessionId;
}

export const DEFAULT_OFFICER_PERMISSIONS: OfficerPermissions = {
  can_resolve_routine: true,
  can_create_work_order: true,
  can_quarantine_spam: true,
  can_request_info: true,
  can_escalate: true,
  can_reassign_team: true,
};

export function parseOfficerPermissions(raw: unknown): OfficerPermissions {
  if (!raw || typeof raw !== "string") return { ...DEFAULT_OFFICER_PERMISSIONS };
  try {
    const parsed = JSON.parse(raw) as Partial<OfficerPermissions>;
    return {
      can_resolve_routine: parsed.can_resolve_routine ?? true,
      can_create_work_order: parsed.can_create_work_order ?? true,
      can_quarantine_spam: parsed.can_quarantine_spam ?? true,
      can_request_info: parsed.can_request_info ?? true,
      can_escalate: parsed.can_escalate ?? true,
      can_reassign_team: parsed.can_reassign_team ?? true,
    };
  } catch {
    return { ...DEFAULT_OFFICER_PERMISSIONS };
  }
}

export const ROLE_LABELS: Record<UserRole, string> = {
  CITIZEN: "Citizen",
  DEPT_STAFF: "Department Staff",
  DEPT_OFFICER: "Department Officer",
  CATEGORY_OFFICER: "Category Grievance Officer",
  ADMIN: "Admin",
};

const VALID_ROLES = new Set<UserRole>([
  "CITIZEN",
  "DEPT_STAFF",
  "DEPT_OFFICER",
  "CATEGORY_OFFICER",
  "ADMIN",
]);

export type WorkflowAction =
  | "OPERATOR_REVIEW"
  | "FORWARD_TO_OFFICER"
  | "RETURN_FOR_CORRECTION"
  | "ACCEPT_CASE"
  | "ASSIGN_OPERATOR_TEAM"
  | "CREATE_MOCK_WORK_ORDER"
  | "FORWARD_TO_CATEGORY_OFFICER"
  | "APPROVE_ROUTING"
  | "DIRECT_DEPT_OFFICER"
  | "REQUEST_INFO"
  | "UPDATE_STATUS"
  | "RESOLVE"
  | "CLOSE"
  | "QUARANTINE_SPAM"
  | "RESTORE_FROM_QUARANTINE"
  | "DEMO_DISPATCH"
  | "REVIEW_PRIORITY"
  | "CITIZEN_DISPUTE"
  | "CITIZEN_REOPEN"
  | "CITIZEN_FEEDBACK"
  | "CITIZEN_REMINDER"
  | "UPDATE_LOCATION";

const ACTION_PERMISSIONS: Record<WorkflowAction, UserRole[]> = {
  OPERATOR_REVIEW: ["DEPT_OFFICER", "ADMIN"],
  FORWARD_TO_OFFICER: ["DEPT_OFFICER", "ADMIN"],
  RETURN_FOR_CORRECTION: ["DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  ACCEPT_CASE: ["DEPT_OFFICER", "ADMIN"],
  ASSIGN_OPERATOR_TEAM: ["DEPT_OFFICER", "ADMIN"],
  CREATE_MOCK_WORK_ORDER: ["DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  FORWARD_TO_CATEGORY_OFFICER: ["DEPT_OFFICER", "ADMIN"],
  APPROVE_ROUTING: ["CATEGORY_OFFICER", "DEPT_OFFICER", "ADMIN"],
  DIRECT_DEPT_OFFICER: ["CATEGORY_OFFICER", "ADMIN"],
  REQUEST_INFO: ["DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  UPDATE_STATUS: ["CATEGORY_OFFICER", "DEPT_OFFICER", "ADMIN"],
  RESOLVE: ["DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  CLOSE: ["CATEGORY_OFFICER", "ADMIN"],
  QUARANTINE_SPAM: ["DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  RESTORE_FROM_QUARANTINE: ["DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  DEMO_DISPATCH: ["DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  REVIEW_PRIORITY: ["CATEGORY_OFFICER", "ADMIN"],
  CITIZEN_DISPUTE: ["CITIZEN", "ADMIN"],
  CITIZEN_REOPEN: ["CITIZEN", "ADMIN"],
  CITIZEN_FEEDBACK: ["CITIZEN", "ADMIN"],
  CITIZEN_REMINDER: ["CITIZEN", "ADMIN"],
  UPDATE_LOCATION: ["CITIZEN", "DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
};

export function invalidateUserAuthCache(
  userId?: string,
  sessionId?: string,
  clearAllSessionStatuses = false
) {
  const prefixes: string[] = [];
  if (userId) {
    prefixes.push(
      `auth:session:${userId}`,
      `auth:profile:${userId}`,
      `auth:sessions:${userId}`,
      `auth:perms:${userId}:`,
      "meta:demo_accounts"
    );
  }
  if (clearAllSessionStatuses) {
    prefixes.push("auth:ses_status:");
  } else if (sessionId) {
    prefixes.push(`auth:ses_status:${sessionId}`);
  }
  if (prefixes.length > 0) {
    invalidateCache(prefixes);
  }
}

export async function listDemoAccounts(): Promise<UserAccountRecord[]> {
  return getCachedAsync("meta:demo_accounts", 300_000, async () => {
    const db = await getDb();
    const [users, assigns] = await Promise.all([
      db
        .prepare(
          `SELECT user_id, email_demo, full_name, role, is_active, assigned_region,
                  designation, permissions_json, created_at
           FROM users
           WHERE is_active = 1
           ORDER BY role, user_id`
        )
        .all<Record<string, unknown>>(),
      db
        .prepare("SELECT user_id, department_id, category_id FROM staff_assignments")
        .all<Record<string, unknown>>(),
    ]);

    const assignMap = new Map<string, Record<string, unknown>[]>();
    for (const a of assigns) {
      const uid = String(a.user_id);
      const list = assignMap.get(uid);
      if (list) list.push(a);
      else assignMap.set(uid, [a]);
    }

    return users.map((u) => {
      const uid = String(u.user_id);
      const myAssigns = assignMap.get(uid) ?? [];
      return {
        user_id: uid,
        email_demo: String(u.email_demo),
        full_name: String(u.full_name),
        role: (String(u.role) === "DEPT_OPERATOR" ? "DEPT_OFFICER" : String(u.role)) as UserRole,
        is_active: Boolean(u.is_active),
        departmentIds: Array.from(
          new Set(
            myAssigns
              .map((a) => (a.department_id ? String(a.department_id) : null))
              .filter((v): v is string => Boolean(v))
          )
        ),
        categoryIds: Array.from(
          new Set(
            myAssigns
              .map((a) => (a.category_id ? String(a.category_id) : null))
              .filter((v): v is string => Boolean(v))
          )
        ),
        assigned_region: u.assigned_region ? String(u.assigned_region) : null,
        designation: u.designation ? String(u.designation) : null,
        permissions: parseOfficerPermissions(u.permissions_json),
        created_at: String(u.created_at),
      };
    });
  });
}

export async function resolveAccountSession(userId: string): Promise<SessionContext | null> {
  return getCachedAsync(`auth:session:${userId}`, 300_000, async () => {
    const db = await getDb();
    const [row, assigns] = await Promise.all([
      db
        .prepare("SELECT user_id, full_name, role, is_active, must_change_password FROM users WHERE user_id = ? LIMIT 1")
        .get<{ user_id: string; full_name: string; role: string; is_active: number; must_change_password?: number }>(userId),
      db
        .prepare("SELECT department_id, category_id FROM staff_assignments WHERE user_id = ?")
        .all<{ department_id: string | null; category_id: string | null }>(userId),
    ]);
    if (!row) return null;

    const normalizedRole = (row.role === "DEPT_OPERATOR" ? "DEPT_OFFICER" : row.role) as UserRole;
    if (!VALID_ROLES.has(normalizedRole)) return null;

    if (normalizedRole !== "CITIZEN") {
      if (!row.is_active) return null;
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
      return {
        userId: row.user_id,
        role: normalizedRole,
        actorName: row.full_name,
        departmentId: departmentIds[0] ?? null,
        categoryId: categoryIds[0] ?? null,
        departmentIds,
        categoryIds,
        mustChangePassword: Boolean(row.must_change_password),
      };
    }

    return {
      userId: row.user_id,
      role: "CITIZEN",
      actorName: row.full_name,
      departmentId: null,
      categoryId: null,
      departmentIds: [],
      categoryIds: [],
    };
  });
}

function parseUtcTimestampMs(raw: string | null | undefined): number {
  if (!raw) return Number.NaN;
  const trimmed = String(raw).trim();
  if (!trimmed) return Number.NaN;
  // Normalize SQL timestamps like "2026-12-30 19:00:00" to UTC ISO
  const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  const normalized = hasTz ? trimmed : `${trimmed.replace(" ", "T")}Z`;
  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) ? parsed : Date.parse(trimmed);
}

async function normalizeParsedSession(
  parsed: Partial<SessionContext> & { supervisoryTargetUserId?: string; mfaVerified?: boolean }
): Promise<SessionContext | null> {
  // Always resolve role and assignments from persisted Postgres users/staff_assignments
  // so client cookies/headers cannot spoof roles, departmentIds, or categoryIds.
  if (parsed.userId) {
    let fromDb = await resolveAccountSession(parsed.userId).catch(() => null);
    if (!fromDb) {
      // Retry once on transient connection/pooler hiccup
      await new Promise((r) => setTimeout(r, 120));
      fromDb = await resolveAccountSession(parsed.userId).catch(() => null);
    }
    if (!fromDb) return null;

    if (isPrivilegedMfaEnforced() && isPrivilegedRole(fromDb.role) && parsed.mfaVerified !== true) {
      return null;
    }

    if (parsed.sessionId) {
      const sharedRevoked = await checkSharedSessionRevoked(parsed.sessionId);
      if (sharedRevoked.revoked || sharedRevoked.storeError) {
        return null;
      }

      const sesTtlMs =
        isSharedRedisConfigured() && process.env.SESSION_STATUS_CACHE_TTL_MS
          ? Math.max(0, Number(process.env.SESSION_STATUS_CACHE_TTL_MS))
          : 0;
      const loadSessionRow = async () => {
        const db = await getDb();
        return db
          .prepare(
            "SELECT session_id, status, created_at, last_active_at FROM user_sessions WHERE session_id = ? AND user_id = ? LIMIT 1"
          )
          .get<{ session_id: string; status: string; created_at: string; last_active_at: string }>(
            parsed.sessionId,
            parsed.userId
          );
      };
      let sRow:
        | { session_id: string; status: string; created_at: string; last_active_at: string }
        | undefined;
      try {
        sRow =
          sesTtlMs > 0
            ? await getCachedAsync(`auth:ses_status:${parsed.sessionId}`, sesTtlMs, loadSessionRow)
            : await loadSessionRow();
      } catch {
        // Retry once on transient DB/pooler connection reset (common on cloud idle connections)
        try {
          await new Promise((r) => setTimeout(r, 150));
          sRow = await loadSessionRow();
        } catch {
          return null;
        }
      }
      // Reject if session was never persisted, revoked, or expired (30m inactivity / 8h max lifetime)
      if (!sRow || sRow.status !== "ACTIVE") {
        return null;
      }
      const nowMs = Date.now();
      const createdMs = parseUtcTimestampMs(sRow.created_at);
      const lastActiveMs = parseUtcTimestampMs(sRow.last_active_at);
      const expiredByMax = Number.isFinite(createdMs) && nowMs - createdMs > SESSION_MAX_LIFETIME_MS;
      const expiredByIdle = Number.isFinite(lastActiveMs) && nowMs - lastActiveMs > SESSION_IDLE_TIMEOUT_MS;
      if (expiredByMax || expiredByIdle) {
        void getDb()
          .then((db) =>
            db
              .prepare("UPDATE user_sessions SET status = 'EXPIRED', revoked_at = ? WHERE session_id = ? AND status = 'ACTIVE'")
              .run(new Date(nowMs).toISOString(), sRow.session_id)
          )
          .catch(() => {});
        return null;
      }
    }

    if (fromDb.role === "ADMIN" && parsed.supervisoryTargetUserId) {
      const target = await resolveAccountSession(parsed.supervisoryTargetUserId);
      if (target && (target.role === "DEPT_OFFICER" || target.role === "CATEGORY_OFFICER")) {
        return {
          ...target,
          sessionId: parsed.sessionId ?? null,
          isSupervisory: true,
          supervisoryAdminId: fromDb.userId,
          supervisoryAdminName: fromDb.actorName,
          readOnly: true,
        };
      }
    }
    return {
      ...fromDb,
      sessionId: parsed.sessionId ?? null,
      isAuthenticated: true,
      ...(parsed.mfaVerified === true ? { mfaVerified: true } : {}),
    };
  }
  return null;
}

function getAuthSigningSecret(): string {
  const explicit = process.env.AUTH_SECRET?.trim() || process.env.SESSION_SECRET?.trim();
  if (explicit) return explicit;
  const dbUrl = process.env.DATABASE_URL?.trim() || "samadhansetu-dev-fallback-key";
  return crypto.createHash("sha256").update(`samadhan-session-v1:${dbUrl}`).digest("hex");
}

export function signSessionCookie(payload: Record<string, unknown>): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getAuthSigningSecret())
    .update(encoded)
    .digest("hex");
  return `${encoded}.${sig}`;
}

export function verifySessionCookie<T = Partial<SessionContext>>(raw: string): T | null {
  if (!raw) return null;
  const dotIdx = raw.indexOf(".");
  if (dotIdx > 0 && !raw.startsWith("{")) {
    const encoded = raw.slice(0, dotIdx);
    const sigHex = raw.slice(dotIdx + 1);
    if (!encoded || !sigHex || sigHex.length !== 64) return null;
    const expectedHex = crypto
      .createHmac("sha256", getAuthSigningSecret())
      .update(encoded)
      .digest("hex");
    try {
      const a = Buffer.from(sigHex, "hex");
      const b = Buffer.from(expectedHex, "hex");
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
      return JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as T;
    } catch {
      return null;
    }
  }
  return null;
}

export const SESSION_IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes sliding inactivity
export const SESSION_MAX_LIFETIME_MS = 8 * 60 * 60 * 1000; // 8 hours absolute max session
export const SESSION_MAX_AGE_SEC = 8 * 60 * 60;

export async function getSessionTiming(
  sessionId: string,
  userId: string
): Promise<{ idleExpiresAt: number; maxExpiresAt: number } | null> {
  try {
    const db = await getDb();
    const row = await db
      .prepare("SELECT status, created_at, last_active_at FROM user_sessions WHERE session_id = ? AND user_id = ? LIMIT 1")
      .get<{ status: string; created_at: string; last_active_at: string }>(sessionId, userId);
    if (!row || row.status !== "ACTIVE") return null;
    const createdMs = parseUtcTimestampMs(row.created_at);
    const lastActiveMs = parseUtcTimestampMs(row.last_active_at);
    const nowMs = Date.now();
    const baseCreated = Number.isFinite(createdMs) ? createdMs : nowMs;
    const baseActive = Number.isFinite(lastActiveMs) ? lastActiveMs : nowMs;
    return {
      idleExpiresAt: baseActive + SESSION_IDLE_TIMEOUT_MS,
      maxExpiresAt: baseCreated + SESSION_MAX_LIFETIME_MS,
    };
  } catch {
    return null;
  }
}

export async function touchSessionActivity(
  sessionId: string,
  userId: string
): Promise<{ ok: boolean; idleExpiresAt?: number; maxExpiresAt?: number; reason?: string }> {
  try {
    const db = await getDb();
    const row = await db
      .prepare("SELECT status, created_at, last_active_at FROM user_sessions WHERE session_id = ? AND user_id = ? LIMIT 1")
      .get<{ status: string; created_at: string; last_active_at: string }>(sessionId, userId);
    if (!row || row.status !== "ACTIVE") {
      return { ok: false, reason: "revoked" };
    }
    const nowMs = Date.now();
    const createdMs = parseUtcTimestampMs(row.created_at);
    const lastActiveMs = parseUtcTimestampMs(row.last_active_at);
    if (Number.isFinite(createdMs) && nowMs - createdMs > SESSION_MAX_LIFETIME_MS) {
      await db
        .prepare("UPDATE user_sessions SET status = 'EXPIRED', revoked_at = ? WHERE session_id = ?")
        .run(new Date(nowMs).toISOString(), sessionId);
      return { ok: false, reason: "max_lifetime" };
    }
    if (Number.isFinite(lastActiveMs) && nowMs - lastActiveMs > SESSION_IDLE_TIMEOUT_MS) {
      await db
        .prepare("UPDATE user_sessions SET status = 'EXPIRED', revoked_at = ? WHERE session_id = ?")
        .run(new Date(nowMs).toISOString(), sessionId);
      return { ok: false, reason: "inactivity" };
    }
    if (!Number.isFinite(lastActiveMs) || nowMs - lastActiveMs >= 30_000) {
      await db
        .prepare("UPDATE user_sessions SET last_active_at = ? WHERE session_id = ?")
        .run(new Date(nowMs).toISOString(), sessionId)
        .catch(() => {});
    }
    return {
      ok: true,
      idleExpiresAt: nowMs + SESSION_IDLE_TIMEOUT_MS,
      maxExpiresAt: (Number.isFinite(createdMs) ? createdMs : nowMs) + SESSION_MAX_LIFETIME_MS,
    };
  } catch {
    return { ok: false, reason: "store_error" };
  }
}

export function getSessionCookieOptions(req?: Request, maxAge = SESSION_MAX_AGE_SEC) {
  const fwdProto = req?.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  const isHttps =
    process.env.COOKIE_SECURE === "true" ||
    fwdProto === "https" ||
    Boolean(req?.url?.startsWith("https://"));
  return {
    path: "/",
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isHttps,
    maxAge,
  };
}

export const getSessionContext = cache(async (): Promise<SessionContext> => {
  const cookieStore = await cookies();
  const rawCookie = cookieStore.get("samadhan_session")?.value;
  if (rawCookie) {
    try {
      const decoded = decodeURIComponent(rawCookie);
      const verified = verifySessionCookie<Partial<SessionContext> & { supervisoryTargetUserId?: string }>(
        decoded
      );
      if (verified) {
        const norm = await normalizeParsedSession(verified);
        if (norm) return norm;
      }
    } catch {
      // fall through to guest
    }
  }

  return {
    userId: null,
    isAuthenticated: false,
    role: "CITIZEN",
    actorName: "Guest User",
    departmentId: null,
    categoryId: null,
    departmentIds: [],
    categoryIds: [],
  };
});

export function isStaffRole(role: UserRole): boolean {
  return role !== "CITIZEN" && role !== "DEPT_STAFF";
}

export function isDepartmentStaffRole(role: UserRole): boolean {
  return role === "DEPT_STAFF";
}

export function canPerformAction(role: UserRole, action: WorkflowAction): boolean {
  return ACTION_PERMISSIONS[action]?.includes(role) ?? false;
}

export async function getEffectiveOfficerPermissions(
  userId: string | null | undefined,
  role: UserRole
): Promise<OfficerPermissions> {
  if (role === "ADMIN") return { ...DEFAULT_OFFICER_PERMISSIONS };
  if (!userId || role === "CITIZEN") {
    return {
      can_resolve_routine: false,
      can_create_work_order: false,
      can_quarantine_spam: false,
      can_request_info: false,
      can_escalate: false,
      can_reassign_team: false,
    };
  }
  return getCachedAsync(`auth:perms:${userId}:${role}`, 180_000, async () => {
    const db = await getDb();
    const [row, roleRows] = await Promise.all([
      db
        .prepare("SELECT permissions_json FROM users WHERE user_id = ?")
        .get<{ permissions_json?: string }>(userId),
      db
        .prepare("SELECT permission_key, allowed FROM role_permissions WHERE role = ?")
        .all<{ permission_key: string; allowed: number }>(role),
    ]);
    const userPerms = parseOfficerPermissions(row?.permissions_json);
    const roleMap = new Map(roleRows.map((r) => [r.permission_key, Boolean(r.allowed)]));

    return {
      can_resolve_routine:
        userPerms.can_resolve_routine &&
        (role === "CATEGORY_OFFICER" ? true : (roleMap.get("resolve_routine_cases") ?? true)),
      can_create_work_order:
        userPerms.can_create_work_order && (roleMap.get("create_work_order") ?? true),
      can_quarantine_spam:
        userPerms.can_quarantine_spam &&
        (role === "CATEGORY_OFFICER" ? true : (roleMap.get("quarantine_spam") ?? true)),
      can_request_info:
        userPerms.can_request_info && (roleMap.get("request_citizen_info") ?? true),
      can_escalate: userPerms.can_escalate,
      can_reassign_team: userPerms.can_reassign_team,
    };
  });
}

export function getEffectiveDeptScope(session: SessionContext): string[] {
  if (session.departmentIds && session.departmentIds.length > 0) return session.departmentIds;
  return session.departmentId ? [session.departmentId] : [];
}

export function getEffectiveCatScope(session: SessionContext): string[] {
  if (session.categoryIds && session.categoryIds.length > 0) return session.categoryIds;
  return session.categoryId ? [session.categoryId] : [];
}

export function canAccessGrievance(
  session: SessionContext,
  grievance: {
    department_id: string;
    category_id: string;
    subcategory?: string;
    routing_mode?: string;
    ai_confidence?: number;
    sensitive: boolean;
    citizen_user_id?: string | null;
    assigned_to_user_id?: string | null;
    escalation_owner_user_id?: string | null;
  }
): boolean {
  if (session.role === "ADMIN") return true;
  if (session.role === "CITIZEN") {
    return Boolean(
      session.isAuthenticated &&
        session.userId &&
        grievance.citizen_user_id &&
        grievance.citizen_user_id === session.userId
    );
  }
  if (session.role === "CATEGORY_OFFICER") {
    if (
      session.userId &&
      (grievance.escalation_owner_user_id === session.userId ||
        grievance.assigned_to_user_id === session.userId)
    ) {
      return true;
    }
    const isWrongRouted =
      grievance.category_id === "C028" ||
      Boolean(grievance.subcategory?.toLowerCase().includes("wrong department")) ||
      (grievance.routing_mode === "HUMAN_REVIEW" && (grievance.ai_confidence ?? 1) < 0.65);
    if (isWrongRouted) return true;
    const cats = getEffectiveCatScope(session);
    const inCategoryScope = cats.length === 0 ? true : cats.includes(grievance.category_id);
    if (!inCategoryScope) return false;
    if (
      grievance.assigned_to_user_id &&
      session.userId &&
      grievance.assigned_to_user_id.startsWith("USR-CAT-") &&
      grievance.assigned_to_user_id !== session.userId
    ) {
      return false;
    }
    return true;
  }
  if (session.role === "DEPT_OFFICER") {
    if (
      session.userId &&
      (grievance.escalation_owner_user_id === session.userId ||
        grievance.assigned_to_user_id === session.userId)
    ) {
      return true;
    }
    const depts = getEffectiveDeptScope(session);
    return depts.length === 0 ? true : depts.includes(grievance.department_id);
  }
  return false;
}
