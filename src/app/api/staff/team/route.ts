import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getEffectiveDeptScope, getSessionContext } from "@/lib/auth";
import { getDb } from "@/lib/db";
import type { DepartmentStaffMemberRecord, SessionContext } from "@/lib/types";

function mapStaffRow(r: Record<string, unknown>): DepartmentStaffMemberRecord {
  return {
    staff_id: String(r.staff_id),
    department_id: String(r.department_id),
    department_name: r.department_name ? String(r.department_name) : undefined,
    reporting_officer_id: String(r.reporting_officer_id),
    full_name: String(r.full_name),
    designation: String(r.designation),
    unit_name: String(r.unit_name),
    email_demo: String(r.email_demo),
    mobile_demo: String(r.mobile_demo),
    assigned_taluka: String(r.assigned_taluka),
    status: (String(r.status || "Active") as DepartmentStaffMemberRecord["status"]),
    verification_status: String(r.verification_status || "Verified"),
    active_cases: Number(r.active_cases ?? 0),
    is_team_lead: Boolean(r.is_team_lead),
    joined_date: String(r.joined_date),
    created_at: String(r.created_at),
  };
}

function canManageDepartment(session: SessionContext, departmentId: string): boolean {
  if (session.role === "ADMIN" || session.role === "CATEGORY_OFFICER") return true;
  if (session.role !== "DEPT_OFFICER") return false;
  const scope = getEffectiveDeptScope(session);
  return scope.length === 0 || scope.includes(departmentId);
}

export async function GET(req: Request) {
  const session = await getSessionContext();
  if (session.role === "CITIZEN") {
    return NextResponse.json({ error: "Forbidden: Staff or Admin session required." }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const deptParam = searchParams.get("departmentId")?.trim().toUpperCase() || "";
  const statusParam = searchParams.get("status")?.trim() || "";
  const unitParam = searchParams.get("unit")?.trim() || "";
  const talukaParam = searchParams.get("taluka")?.trim() || "";
  const q = searchParams.get("q")?.trim().toLowerCase() || "";

  const db = getDb();
  const conds: string[] = [];
  const params: (string | number)[] = [];

  if (session.role === "DEPT_OFFICER") {
    const scope = getEffectiveDeptScope(session);
    if (scope.length > 0) {
      conds.push(`s.department_id IN (${scope.map(() => "?").join(",")})`);
      params.push(...scope);
    }
  } else if (deptParam && deptParam !== "ALL") {
    conds.push("s.department_id = ?");
    params.push(deptParam);
  }

  if (statusParam && statusParam !== "ALL") {
    conds.push("s.status = ?");
    params.push(statusParam);
  }
  if (unitParam && unitParam !== "ALL") {
    conds.push("s.unit_name = ?");
    params.push(unitParam);
  }
  if (talukaParam && talukaParam !== "ALL") {
    conds.push("s.assigned_taluka = ?");
    params.push(talukaParam);
  }

  const where = conds.length > 0 ? `WHERE ${conds.join(" AND ")}` : "";
  const rows = db
    .prepare(
      `SELECT s.*, d.department_name
       FROM department_staff_members s
       LEFT JOIN departments d ON d.department_id = s.department_id
       ${where}
       ORDER BY s.department_id ASC, s.is_team_lead DESC, s.staff_id ASC`
    )
    .all(...params) as Record<string, unknown>[];

  let items = rows.map(mapStaffRow);
  if (q) {
    items = items.filter((m) =>
      `${m.staff_id} ${m.full_name} ${m.designation} ${m.email_demo} ${m.mobile_demo} ${m.unit_name} ${m.assigned_taluka} ${m.department_id} ${m.department_name ?? ""}`
        .toLowerCase()
        .includes(q)
    );
  }

  return NextResponse.json({
    ok: true,
    items,
    total: items.length,
  });
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  if (session.role === "CITIZEN") {
    return NextResponse.json({ error: "Forbidden: Staff or Admin session required." }, { status: 403 });
  }

  const body = (await req.json()) as {
    departmentId?: string;
    fullName?: string;
    designation?: string;
    unitName?: string;
    emailDemo?: string;
    mobileDemo?: string;
    assignedTaluka?: string;
    isTeamLead?: boolean;
  };

  const scope = getEffectiveDeptScope(session);
  const departmentId = (body.departmentId?.trim().toUpperCase() || scope[0] || "D001");
  if (!canManageDepartment(session, departmentId)) {
    return NextResponse.json({ error: "Forbidden: outside your department scope." }, { status: 403 });
  }

  const fullName = String(body.fullName ?? "").trim();
  const designation = String(body.designation ?? "").trim() || "Field Staff Officer";
  const unitName = String(body.unitName ?? "").trim() || "Field Inspection Unit";
  const emailDemo = String(body.emailDemo ?? "").trim().toLowerCase();
  const mobileDemo = String(body.mobileDemo ?? "").trim() || "9822109900";
  const assignedTaluka = String(body.assignedTaluka ?? "").trim() || "Nanded";

  if (!fullName || !emailDemo) {
    return NextResponse.json({ error: "fullName and emailDemo are required." }, { status: 400 });
  }

  const db = getDb();
  const now = new Date();
  const joinedDate = `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()}`;
  const staffId = `STF-${departmentId}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
  const reportingOfficerId = `USR-OFF-${departmentId}`;

  db.prepare(
    `INSERT INTO department_staff_members (
       staff_id, department_id, reporting_officer_id, full_name, designation,
       unit_name, email_demo, mobile_demo, assigned_taluka, status,
       verification_status, active_cases, is_team_lead, joined_date, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', 'Verified', 0, ?, ?, ?)`
  ).run(
    staffId,
    departmentId,
    reportingOfficerId,
    fullName,
    designation,
    unitName,
    emailDemo,
    mobileDemo,
    assignedTaluka,
    body.isTeamLead ? 1 : 0,
    joinedDate,
    now.toISOString()
  );

  const row = db
    .prepare(
      `SELECT s.*, d.department_name
       FROM department_staff_members s
       LEFT JOIN departments d ON d.department_id = s.department_id
       WHERE s.staff_id = ?`
    )
    .get(staffId) as Record<string, unknown>;

  return NextResponse.json({ ok: true, item: mapStaffRow(row) }, { status: 201 });
}

export async function PATCH(req: Request) {
  const session = await getSessionContext();
  if (session.role === "CITIZEN") {
    return NextResponse.json({ error: "Forbidden: Staff or Admin session required." }, { status: 403 });
  }

  const body = (await req.json()) as {
    staffId?: string;
    status?: "Active" | "On Field" | "On Leave" | "Inactive";
    fullName?: string;
    designation?: string;
    unitName?: string;
    emailDemo?: string;
    mobileDemo?: string;
    assignedTaluka?: string;
    isTeamLead?: boolean;
    incrementActiveCases?: number;
  };

  const staffId = String(body.staffId ?? "").trim();
  if (!staffId) {
    return NextResponse.json({ error: "staffId is required." }, { status: 400 });
  }

  const db = getDb();
  const current = db
    .prepare("SELECT * FROM department_staff_members WHERE staff_id = ? LIMIT 1")
    .get(staffId) as Record<string, unknown> | undefined;

  if (!current) {
    return NextResponse.json({ error: "Staff member not found." }, { status: 404 });
  }

  if (!canManageDepartment(session, String(current.department_id))) {
    return NextResponse.json({ error: "Forbidden: outside your department scope." }, { status: 403 });
  }

  const nextStatus = body.status ?? String(current.status);
  const nextName = body.fullName !== undefined ? body.fullName.trim() : String(current.full_name);
  const nextDesig = body.designation !== undefined ? body.designation.trim() : String(current.designation);
  const nextUnit = body.unitName !== undefined ? body.unitName.trim() : String(current.unit_name);
  const nextEmail = body.emailDemo !== undefined ? body.emailDemo.trim().toLowerCase() : String(current.email_demo);
  const nextMobile = body.mobileDemo !== undefined ? body.mobileDemo.trim() : String(current.mobile_demo);
  const nextTaluka = body.assignedTaluka !== undefined ? body.assignedTaluka.trim() : String(current.assigned_taluka);
  const nextLead = body.isTeamLead !== undefined ? (body.isTeamLead ? 1 : 0) : Number(current.is_team_lead ?? 0);
  const nextCases = Math.max(
    0,
    Number(current.active_cases ?? 0) + (typeof body.incrementActiveCases === "number" ? body.incrementActiveCases : 0)
  );

  db.prepare(
    `UPDATE department_staff_members
     SET status = ?, full_name = ?, designation = ?, unit_name = ?,
         email_demo = ?, mobile_demo = ?, assigned_taluka = ?,
         is_team_lead = ?, active_cases = ?
     WHERE staff_id = ?`
  ).run(
    nextStatus,
    nextName,
    nextDesig,
    nextUnit,
    nextEmail,
    nextMobile,
    nextTaluka,
    nextLead,
    nextCases,
    staffId
  );

  const updated = db
    .prepare(
      `SELECT s.*, d.department_name
       FROM department_staff_members s
       LEFT JOIN departments d ON d.department_id = s.department_id
       WHERE s.staff_id = ?`
    )
    .get(staffId) as Record<string, unknown>;

  return NextResponse.json({ ok: true, item: mapStaffRow(updated) });
}
