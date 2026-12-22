import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  listCategorySummaries,
  listDepartmentSummaries,
} from "@/lib/grievance-service";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await getSessionContext();
  if (session.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Forbidden: explicit Admin role required." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const action = searchParams.get("action");

  if (action === "dept-staff") {
    const departmentId = searchParams.get("departmentId")?.trim().toUpperCase();
    if (!departmentId) {
      return NextResponse.json(
        { error: "departmentId is required." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const department = (await db
      .prepare("SELECT * FROM departments WHERE department_id = ?")
      .get(departmentId)) as Record<string, unknown> | undefined;

    if (!department) {
      return NextResponse.json(
        { error: `Department ${departmentId} not found.` },
        { status: 404 }
      );
    }

    const deptOfficers = (await db
      .prepare(
        `SELECT DISTINCT u.user_id AS staff_id, u.full_name,
                COALESCE(u.designation, 'Departmental Officer') AS designation,
                ? AS department_id,
                u.email_demo,
                COALESCE(u.mobile_demo, '') AS mobile_demo,
                CASE WHEN u.is_active = 1 THEN 'Active' ELSE 'Inactive' END AS status,
                'Departmental Officer' AS assigned_role,
                COALESCE(u.assigned_region, 'All Talukas') AS assigned_taluka,
                'Command Unit' AS unit_name
         FROM users u
         JOIN staff_assignments sa ON sa.user_id = u.user_id
         WHERE sa.department_id = ? AND u.role = 'DEPT_OFFICER'
         ORDER BY u.full_name ASC`
      )
      .all(departmentId, departmentId)) as Record<string, unknown>[];

    const fieldStaff = (await db
      .prepare(
        `SELECT staff_id, full_name, designation, department_id, email_demo,
                mobile_demo, status,
                CASE WHEN is_team_lead = 1 THEN 'Team Lead' ELSE 'Department Staff' END AS assigned_role,
                assigned_taluka, unit_name
         FROM department_staff_members
         WHERE department_id = ?
         ORDER BY is_team_lead DESC, full_name ASC`
      )
      .all(departmentId)) as Record<string, unknown>[];

    return NextResponse.json({
      ok: true,
      department,
      staff: [...deptOfficers, ...fieldStaff],
    });
  }

  return NextResponse.json({
    ok: true,
    departments: await listDepartmentSummaries(),
    categories: await listCategorySummaries(),
  });
}
