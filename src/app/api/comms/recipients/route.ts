import { NextResponse } from "next/server";
import { getSessionContext, isStaffRole } from "@/lib/auth";
import { isAllowedRequestPair } from "@/lib/comms-service";
import { getDb } from "@/lib/db";
import type { UserRole } from "@/lib/types";

export async function GET(req: Request) {
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);
  const targetRole = searchParams.get("role") ?? "ALL";
  const departmentId = searchParams.get("departmentId") ?? "ALL";
  const mode = searchParams.get("mode") ?? "request";

  const allowedChatStaff = mode === "chat" && session.isAuthenticated && session.role !== "CITIZEN";
  if (!isStaffRole(session.role) && !allowedChatStaff) {
    return NextResponse.json({ error: "Forbidden: staff or admin role required." }, { status: 403 });
  }

  const myDeptIds = new Set(
    (session.departmentIds ?? []).map((d) => String(d).trim()).filter(Boolean)
  );

  const db = await getDb();
  const [users, assignments, categories, deptStaffRows] = await Promise.all([
    db
      .prepare(
        `SELECT user_id, email_demo, full_name, role, is_active
         FROM users
         WHERE is_active = 1 AND role != 'CITIZEN' AND user_id != ?
         ORDER BY role ASC, full_name ASC`
      )
      .all(session.userId ?? "") as Promise<
      Array<{
        user_id: string;
        email_demo: string;
        full_name: string;
        role: UserRole;
        is_active: number;
      }>
    >,
    db
      .prepare(
        `SELECT sa.user_id, sa.department_id, sa.category_id, d.department_name
         FROM staff_assignments sa
         LEFT JOIN departments d ON sa.department_id = d.department_id`
      )
      .all() as Promise<
      Array<{
        user_id: string;
        department_id: string | null;
        category_id: string | null;
        department_name: string | null;
      }>
    >,
    db
      .prepare("SELECT category_id, responsible_department_id FROM categories")
      .all() as Promise<Array<{ category_id: string; responsible_department_id: string | null }>>,
    mode === "chat"
      ? (db
          .prepare(
            `SELECT staff_id, department_id, full_name, designation, email_demo
             FROM department_staff_members
             ORDER BY is_team_lead DESC, full_name ASC`
          )
          .all() as Promise<
          Array<{
            staff_id: string;
            department_id: string;
            full_name: string;
            designation: string | null;
            email_demo: string | null;
          }>
        >)
      : Promise.resolve([]),
  ]);

  const catToDept = new Map<string, string>();
  for (const c of categories) {
    if (c.category_id && c.responsible_department_id) {
      catToDept.set(c.category_id, c.responsible_department_id);
    }
  }

  const mappedUsers = users
    .filter((u) => {
      if (mode === "request" && !isAllowedRequestPair(session.role, u.role)) return false;
      if (targetRole !== "ALL" && u.role !== targetRole) return false;
      return true;
    })
    .map((u) => {
      const userAsns = assignments.filter((a) => a.user_id === u.user_id);
      const explicitDeptIds = userAsns.map((a) => a.department_id).filter(Boolean) as string[];
      const departmentNames = userAsns.map((a) => a.department_name).filter(Boolean) as string[];
      const categoryIds = userAsns.map((a) => a.category_id).filter(Boolean) as string[];
      const resolvedCatDepts = categoryIds
        .map((cid) => catToDept.get(cid))
        .filter((d): d is string => Boolean(d));
      const departmentIds = Array.from(new Set([...explicitDeptIds, ...resolvedCatDepts]));
      const designation =
        u.role === "ADMIN"
          ? "System Administrator"
          : u.role === "CATEGORY_OFFICER"
            ? "Grievance Officer"
            : u.role === "DEPT_STAFF"
              ? "Department Staff"
              : "Departmental Officer";
      return {
        user_id: u.user_id,
        email_demo: String(u.email_demo ?? "").trim().toLowerCase(),
        full_name: u.full_name,
        role: u.role,
        is_active: Boolean(u.is_active),
        designation,
        departmentIds,
        departmentNames,
        categoryIds,
      };
    });

  const seenEmails = new Set(mappedUsers.map((u) => u.email_demo).filter(Boolean));
  const seenNamesByDept = new Set(
    mappedUsers.flatMap((u) =>
      u.departmentIds.map((d) => `${d}:${u.full_name.trim().toLowerCase()}`)
    )
  );

  const extraStaffRecipients = deptStaffRows
    .filter((s) => {
      const em = String(s.email_demo ?? "").trim().toLowerCase();
      if (em && seenEmails.has(em)) return false;
      const nameKey = `${s.department_id}:${s.full_name.trim().toLowerCase()}`;
      if (seenNamesByDept.has(nameKey)) return false;
      return true;
    })
    .map((s) => ({
      user_id: s.staff_id,
      email_demo: String(s.email_demo ?? "").trim().toLowerCase(),
      full_name: s.full_name,
      role: "DEPT_STAFF" as UserRole,
      is_active: true,
      designation: s.designation?.trim() || "Department Staff",
      departmentIds: [s.department_id],
      departmentNames: [] as string[],
      categoryIds: [] as string[],
    }));

  const recipients = [...mappedUsers, ...extraStaffRecipients]
    .filter((r) => {
      if (mode === "chat") {
        if (session.role === "DEPT_OFFICER") {
          if (r.role === "ADMIN") return true;
          if (r.role === "DEPT_STAFF" || r.role === "CATEGORY_OFFICER") {
            return myDeptIds.size === 0 || r.departmentIds.some((d) => myDeptIds.has(d));
          }
          return false;
        }
        if (session.role === "DEPT_STAFF") {
          if (r.role === "ADMIN") return true;
          if (r.role === "DEPT_OFFICER" || r.role === "CATEGORY_OFFICER") {
            return myDeptIds.size === 0 || r.departmentIds.some((d) => myDeptIds.has(d));
          }
          return false;
        }
        if (session.role === "CATEGORY_OFFICER") {
          return r.role === "ADMIN" || r.role === "DEPT_OFFICER";
        }
      }
      if (departmentId !== "ALL" && (r.role === "DEPT_OFFICER" || r.role === "DEPT_STAFF")) {
        return r.departmentIds.includes(departmentId);
      }
      return true;
    })
    .map(({ email_demo: _omit, ...rest }) => rest);

  return NextResponse.json({ ok: true, recipients });
}
