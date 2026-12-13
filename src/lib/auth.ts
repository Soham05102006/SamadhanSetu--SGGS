import { cookies, headers } from "next/headers";
import { getDb } from "./db";
import type { SessionContext, UserAccountRecord, UserRole } from "./types";

export const ROLE_LABELS: Record<UserRole, string> = {
  CITIZEN: "Citizen",
  DEPT_OPERATOR: "Department Operator",
  DEPT_OFFICER: "Department Officer",
  CATEGORY_OFFICER: "Category Grievance Officer",
  ADMIN: "Admin",
};

const VALID_ROLES = new Set<UserRole>([
  "CITIZEN",
  "DEPT_OPERATOR",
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
  | "CITIZEN_DISPUTE"
  | "CITIZEN_REOPEN";

const ACTION_PERMISSIONS: Record<WorkflowAction, UserRole[]> = {
  OPERATOR_REVIEW: ["DEPT_OPERATOR", "DEPT_OFFICER", "ADMIN"],
  FORWARD_TO_OFFICER: ["DEPT_OPERATOR", "ADMIN"],
  RETURN_FOR_CORRECTION: ["DEPT_OPERATOR", "CATEGORY_OFFICER", "ADMIN"],
  ACCEPT_CASE: ["DEPT_OFFICER", "ADMIN"],
  ASSIGN_OPERATOR_TEAM: ["DEPT_OFFICER", "ADMIN"],
  CREATE_MOCK_WORK_ORDER: ["DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  FORWARD_TO_CATEGORY_OFFICER: ["DEPT_OFFICER", "ADMIN"],
  APPROVE_ROUTING: ["CATEGORY_OFFICER", "DEPT_OFFICER", "ADMIN"],
  DIRECT_DEPT_OFFICER: ["CATEGORY_OFFICER", "ADMIN"],
  REQUEST_INFO: ["DEPT_OPERATOR", "DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  UPDATE_STATUS: ["CATEGORY_OFFICER", "DEPT_OFFICER", "ADMIN"],
  RESOLVE: ["DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  CLOSE: ["CATEGORY_OFFICER", "ADMIN"],
  QUARANTINE_SPAM: ["DEPT_OPERATOR", "DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  RESTORE_FROM_QUARANTINE: ["DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  DEMO_DISPATCH: ["DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  CITIZEN_DISPUTE: ["CITIZEN", "ADMIN"],
  CITIZEN_REOPEN: ["CITIZEN", "ADMIN"],
};

export function listDemoAccounts(): UserAccountRecord[] {
  const db = getDb();
  const users = db
    .prepare("SELECT * FROM users WHERE is_active = 1 ORDER BY role, user_id")
    .all() as Record<string, unknown>[];
  const assigns = db
    .prepare("SELECT * FROM staff_assignments")
    .all() as Record<string, unknown>[];

  return users.map((u) => {
    const uid = String(u.user_id);
    const myAssigns = assigns.filter((a) => String(a.user_id) === uid);
    return {
      user_id: uid,
      email_demo: String(u.email_demo),
      full_name: String(u.full_name),
      role: String(u.role) as UserRole,
      is_active: Boolean(u.is_active),
      departmentIds: myAssigns
        .map((a) => (a.department_id ? String(a.department_id) : null))
        .filter((v): v is string => Boolean(v)),
      categoryIds: myAssigns
        .map((a) => (a.category_id ? String(a.category_id) : null))
        .filter((v): v is string => Boolean(v)),
      created_at: String(u.created_at),
    };
  });
}

export function resolveAccountSession(userId: string): SessionContext | null {
  const accounts = listDemoAccounts();
  const found = accounts.find((a) => a.user_id === userId);
  if (!found) return null;
  return {
    userId: found.user_id,
    role: found.role,
    actorName: found.full_name,
    departmentId: found.departmentIds[0] ?? null,
    categoryId: found.categoryIds[0] ?? null,
    departmentIds: found.departmentIds,
    categoryIds: found.categoryIds,
  };
}

function normalizeParsedSession(parsed: Partial<SessionContext>): SessionContext | null {
  // Always resolve role and assignments from persisted SQLite users/staff_assignments
  // so client cookies/headers cannot spoof roles, departmentIds, or categoryIds.
  if (parsed.userId) {
    const fromDb = resolveAccountSession(parsed.userId);
    if (fromDb) return fromDb;
  }
  return null;
}

export async function getSessionContext(): Promise<SessionContext> {
  const headerStore = await headers();
  const rawHeader = headerStore.get("x-samadhan-session");
  if (rawHeader) {
    try {
      const norm = normalizeParsedSession(JSON.parse(rawHeader) as Partial<SessionContext>);
      if (norm) return norm;
    } catch {
      // fall through to cookie
    }
  }

  const cookieStore = await cookies();
  const rawCookie = cookieStore.get("samadhan_session")?.value;
  if (rawCookie) {
    try {
      const norm = normalizeParsedSession(
        JSON.parse(decodeURIComponent(rawCookie)) as Partial<SessionContext>
      );
      if (norm) return norm;
    } catch {
      // fall through to default
    }
  }

  return {
    userId: "USR-CITIZEN-01",
    role: "CITIZEN",
    actorName: "Aarav Citizen (Demo)",
    departmentId: null,
    categoryId: null,
    departmentIds: [],
    categoryIds: [],
  };
}

export function isStaffRole(role: UserRole): boolean {
  return role !== "CITIZEN";
}

export function canPerformAction(role: UserRole, action: WorkflowAction): boolean {
  return ACTION_PERMISSIONS[action]?.includes(role) ?? false;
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
  grievance: { department_id: string; category_id: string; sensitive: boolean }
): boolean {
  if (session.role === "ADMIN") return true;
  if (session.role === "CITIZEN") return true;
  if (session.role === "CATEGORY_OFFICER") {
    const cats = getEffectiveCatScope(session);
    return cats.length === 0 ? true : cats.includes(grievance.category_id);
  }
  if (session.role === "DEPT_OPERATOR" || session.role === "DEPT_OFFICER") {
    const depts = getEffectiveDeptScope(session);
    return depts.length === 0 ? true : depts.includes(grievance.department_id);
  }
  return true;
}
