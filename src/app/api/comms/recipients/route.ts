import { NextResponse } from "next/server";
import { getSessionContext, isStaffRole } from "@/lib/auth";
import { isAllowedRequestPair } from "@/lib/comms-service";
import { getDb } from "@/lib/db";
import type { UserRole } from "@/lib/types";

export async function GET(req: Request) {
  const session = await getSessionContext();
  if (!isStaffRole(session.role)) {
    return NextResponse.json({ error: "Forbidden: staff or admin role required." }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const targetRole = searchParams.get("role") ?? "ALL";
  const departmentId = searchParams.get("departmentId") ?? "ALL";
  const mode = searchParams.get("mode") ?? "request";

  const db = await getDb();
  const users = (await db
    .prepare(
      `SELECT user_id, full_name, role, is_active
       FROM users
       WHERE is_active = 1 AND role != 'CITIZEN' AND user_id != ?
       ORDER BY role ASC, full_name ASC`
    )
    .all(session.userId ?? "")) as Array<{
    user_id: string;
    full_name: string;
    role: UserRole;
    is_active: number;
  }>;

  const assignments = (await db
    .prepare(
      `SELECT sa.user_id, sa.department_id, sa.category_id, d.department_name
       FROM staff_assignments sa
       LEFT JOIN departments d ON sa.department_id = d.department_id`
    )
    .all()) as Array<{
    user_id: string;
    department_id: string | null;
    category_id: string | null;
    department_name: string | null;
  }>;

  const recipients = users
    .filter((u) => {
      if (mode === "request" && !isAllowedRequestPair(session.role, u.role)) return false;
      if (targetRole !== "ALL" && u.role !== targetRole) return false;
      return true;
    })
    .map((u) => {
      const userAsns = assignments.filter((a) => a.user_id === u.user_id);
      const departmentIds = userAsns.map((a) => a.department_id).filter(Boolean) as string[];
      const departmentNames = userAsns.map((a) => a.department_name).filter(Boolean) as string[];
      const categoryIds = userAsns.map((a) => a.category_id).filter(Boolean) as string[];
      const designation =
        u.role === "ADMIN"
          ? "System Administrator"
          : u.role === "CATEGORY_OFFICER"
            ? "Category Grievance Officer"
            : "Departmental Officer";
      return {
        user_id: u.user_id,
        full_name: u.full_name,
        role: u.role,
        is_active: Boolean(u.is_active),
        designation,
        departmentIds,
        departmentNames,
        categoryIds,
      };
    })
    .filter((r) => {
      if (departmentId !== "ALL" && r.role === "DEPT_OFFICER") {
        return r.departmentIds.includes(departmentId);
      }
      return true;
    });

  return NextResponse.json({ ok: true, recipients });
}
