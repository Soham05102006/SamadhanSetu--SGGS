import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getEffectiveDeptScope, getSessionContext } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { deliverSingleEmail } from "@/lib/notification-service";
import { hashPasswordScrypt } from "@/lib/password-utils";
import { getCachedAsync, invalidateAllOperationalCaches } from "@/lib/server-cache";
import type {
  DepartmentStaffMemberRecord,
  DepartmentTeamSummary,
  PriorityLevel,
  SessionContext,
  StaffAssignedComplaintSummary,
} from "@/lib/types";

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
  if (session.role === "ADMIN") return true;
  if (session.role !== "DEPT_OFFICER") return false;
  const scope = getEffectiveDeptScope(session);
  return scope.length === 0 || scope.includes(departmentId);
}

export async function GET(req: Request) {
  const session = await getSessionContext();
  if (session.role !== "DEPT_OFFICER" && session.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Forbidden: Department Officer or Admin session required." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const deptParam = searchParams.get("departmentId")?.trim().toUpperCase() || "";
  const statusParam = searchParams.get("status")?.trim() || "";
  const unitParam = searchParams.get("unit")?.trim() || "";
  const talukaParam = searchParams.get("taluka")?.trim() || "";
  const q = searchParams.get("q")?.trim().toLowerCase() || "";

  const scopeKey =
    session.role === "DEPT_OFFICER"
      ? getEffectiveDeptScope(session).join(",")
      : deptParam || "ALL";
  const cacheKey = `dept:team:${session.role}:${scopeKey}:${statusParam}:${unitParam}:${talukaParam}:${q}`;

  const payload = await getCachedAsync(cacheKey, 30_000, async () => {
    const db = await getDb();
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
    const knownDepts =
      session.role === "DEPT_OFFICER"
        ? getEffectiveDeptScope(session)
        : deptParam && deptParam !== "ALL"
          ? [deptParam]
          : [];

    const [rows, prefetchedGrvRows] = await Promise.all([
      db
        .prepare(
          `SELECT s.*, d.department_name
           FROM department_staff_members s
           LEFT JOIN departments d ON d.department_id = s.department_id
           ${where}
           ORDER BY s.department_id ASC, s.is_team_lead DESC, s.staff_id ASC`
        )
        .all(...params) as Promise<Record<string, unknown>[]>,
      knownDepts.length > 0
        ? (db
            .prepare(
              `SELECT grievance_id, department_id, subcategory, status, priority,
                      broad_location_taluka, broad_location_locality, submission_date,
                      resolution_date, sla_days, COALESCE(assigned_team, '') as assigned_team,
                      CASE
                        WHEN status NOT IN ('Resolved', 'Closed')
                          AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(submission_date, '')::timestamptz)) / 86400.0) > sla_days THEN 1
                        ELSE 0
                      END as is_overdue
               FROM grievances
               WHERE is_quarantined = 0 AND department_id IN (${knownDepts.map(() => "?").join(",")})
               ORDER BY is_overdue DESC, submission_date DESC`
            )
            .all(...knownDepts) as Promise<Array<Record<string, unknown>>>)
        : Promise.resolve(null),
    ]);

    let items = rows.map(mapStaffRow);

    const deptIds = Array.from(new Set(items.map((m) => m.department_id).filter(Boolean)));
    const grvByDept = new Map<
      string,
      Array<{
        grievance_id: string;
        department_id: string;
        subcategory: string;
        status: string;
        priority: PriorityLevel;
        broad_location_taluka: string;
        broad_location_locality: string;
        submission_date: string;
        resolution_date: string | null;
        sla_days: number;
        assigned_team: string;
        is_overdue: boolean;
      }>
    >();

    if (deptIds.length > 0) {
      const grvRows =
        prefetchedGrvRows ??
        ((await db
          .prepare(
            `SELECT grievance_id, department_id, subcategory, status, priority,
                    broad_location_taluka, broad_location_locality, submission_date,
                    resolution_date, sla_days, COALESCE(assigned_team, '') as assigned_team,
                    CASE
                      WHEN status NOT IN ('Resolved', 'Closed')
                        AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(submission_date, '')::timestamptz)) / 86400.0) > sla_days THEN 1
                      ELSE 0
                    END as is_overdue
             FROM grievances
             WHERE is_quarantined = 0 AND department_id IN (${deptIds.map(() => "?").join(",")})
             ORDER BY is_overdue DESC, submission_date DESC`
          )
          .all(...deptIds)) as Array<Record<string, unknown>>);

      for (const r of grvRows) {
        const deptId = String(r.department_id);
        const list = grvByDept.get(deptId) ?? [];
        list.push({
          grievance_id: String(r.grievance_id),
          department_id: deptId,
          subcategory: String(r.subcategory),
          status: String(r.status),
          priority: String(r.priority) as PriorityLevel,
          broad_location_taluka: String(r.broad_location_taluka ?? ""),
          broad_location_locality: String(r.broad_location_locality ?? ""),
          submission_date: String(r.submission_date),
          resolution_date: r.resolution_date ? String(r.resolution_date) : null,
          sla_days: Number(r.sla_days ?? 5),
          assigned_team: String(r.assigned_team ?? ""),
          is_overdue: Boolean(r.is_overdue),
        });
        grvByDept.set(deptId, list);
      }
    }

    let unassignedCount = 0;
    const matchedGids = new Set<string>();

    items = items.map((m) => {
      const deptGrvs = grvByDept.get(m.department_id) ?? [];
      const nameNeedle = m.full_name.trim().toLowerCase();
      const mine: StaffAssignedComplaintSummary[] = [];
      let solved = 0;
      let pending = 0;
      let inProgress = 0;
      let overdue = 0;

      for (const g of deptGrvs) {
        const teamLower = g.assigned_team.toLowerCase();
        if (!nameNeedle || !teamLower.includes(nameNeedle)) continue;
        matchedGids.add(g.grievance_id);
        const isSolved = g.status === "Resolved" || g.status === "Closed";
        if (isSolved) {
          solved++;
        } else {
          pending++;
          if (g.status === "In Progress") inProgress++;
          if (g.is_overdue) overdue++;
        }
        mine.push({
          grievance_id: g.grievance_id,
          subcategory: g.subcategory,
          status: g.status,
          priority: g.priority,
          broad_location_taluka: g.broad_location_taluka,
          broad_location_locality: g.broad_location_locality,
          submission_date: g.submission_date,
          resolution_date: g.resolution_date,
          sla_days: g.sla_days,
          is_overdue: g.is_overdue,
        });
      }

      const totalAssigned = mine.length;
      const solveRatePct = totalAssigned > 0 ? Math.round((solved / totalAssigned) * 100) : 0;

      return {
        ...m,
        active_cases: pending > 0 ? pending : m.active_cases,
        total_assigned: totalAssigned,
        solved_count: solved,
        pending_count: pending,
        in_progress_count: inProgress,
        overdue_count: overdue,
        solve_rate_pct: solveRatePct,
        assigned_complaints: mine,
      };
    });

    for (const deptGrvs of grvByDept.values()) {
      for (const g of deptGrvs) {
        if (!matchedGids.has(g.grievance_id)) unassignedCount++;
      }
    }

    if (q) {
      items = items.filter((m) =>
        `${m.staff_id} ${m.full_name} ${m.designation} ${m.email_demo} ${m.mobile_demo} ${m.unit_name} ${m.assigned_taluka} ${m.department_id} ${m.department_name ?? ""}`
          .toLowerCase()
          .includes(q)
      );
    }

    const summary: DepartmentTeamSummary = {
      totalStaff: items.length,
      activeCount: items.filter((m) => m.status === "Active").length,
      onFieldCount: items.filter((m) => m.status === "On Field").length,
      onLeaveCount: items.filter((m) => m.status === "On Leave").length,
      totalAssigned: items.reduce((acc, m) => acc + (m.total_assigned ?? 0), 0),
      totalSolved: items.reduce((acc, m) => acc + (m.solved_count ?? 0), 0),
      totalPending: items.reduce((acc, m) => acc + (m.pending_count ?? 0), 0),
      totalOverdue: items.reduce((acc, m) => acc + (m.overdue_count ?? 0), 0),
      unassignedCount,
    };

    return {
      ok: true as const,
      items,
      total: items.length,
      summary,
    };
  });

  return NextResponse.json(payload);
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

  const db = await getDb();
  const now = new Date();
  const nowIso = now.toISOString();
  const joinedDate = `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()}`;
  const staffId = `STF-${departmentId}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
  const reportingOfficerId = `USR-OFF-${departmentId}`;
  const tempPassword = `Sm#${crypto.randomBytes(9).toString("base64url")}9!`;
  const passwordHash = hashPasswordScrypt(tempPassword);
  const tempExpiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

  await db.prepare(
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
    nowIso
  );

  // Create linked DEPT_STAFF user account if email doesn't already exist in users
  const existingUser = await db
    .prepare("SELECT user_id FROM users WHERE LOWER(email_demo) = LOWER(?) LIMIT 1")
    .get<{ user_id: string }>(emailDemo);

  let createdUserId: string | null = null;
  let emailDelivery: "SENT" | "FAILED" | "SKIPPED_EXISTING_USER" = "SKIPPED_EXISTING_USER";
  let emailError: string | null = null;

  if (!existingUser) {
    createdUserId = `USR-STF-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
    await db.transaction(async (tx) => {
      await tx.prepare(
        `INSERT INTO users (
           user_id, email_demo, full_name, role, preferred_language, must_change_password,
           password_hash, password_updated_at, temp_password_expires_at,
           is_active, account_status, assigned_region, designation, created_at
         ) VALUES (?, ?, ?, 'DEPT_STAFF', 'en', 1, ?, ?, ?, 0, 'Pending Activation', ?, ?, ?)`
      ).run(
        createdUserId,
        emailDemo,
        fullName,
        passwordHash,
        nowIso,
        tempExpiresAt,
        assignedTaluka,
        designation,
        nowIso
      );
      await tx.prepare(
        "INSERT INTO staff_assignments (assignment_id, user_id, department_id, category_id, is_primary, created_at) VALUES (?, ?, ?, NULL, 1, ?)"
      ).run(`ASN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, createdUserId, departmentId, nowIso);
    });

    const mailRes = await deliverSingleEmail({
      to: emailDemo,
      subject: "Welcome to Samadhan Setu – Your Account Credentials",
      text: [
        `Dear ${fullName},`,
        "",
        "Welcome to Samadhan Setu – Digital Grievance Redressal System.",
        "",
        "Your account has been successfully created.",
        "",
        "Your login details:",
        `- Email: ${emailDemo}`,
        `- Temporary Password: ${tempPassword}`,
        "- Assigned Role: Department Staff",
        `- Department: ${departmentId}`,
        "",
        "IMPORTANT SECURITY INSTRUCTIONS:",
        "This is a one-time temporary password. You must log in and immediately create your new personal password before accessing your dashboard.",
        "Your account will remain restricted until your password is successfully changed.",
        "",
        "Regards,",
        "Samadhan Setu Administration Team",
      ].join("\n"),
      html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
        <div style="background:#142B49;color:#fff;padding:16px 20px;font-weight:700;">Welcome to Samadhan Setu – Your Account Credentials</div>
        <div style="padding:20px;font-size:14px;line-height:1.55;color:#1e293b;">
          <p>Dear ${fullName},</p>
          <p>Welcome to Samadhan Setu – Digital Grievance Redressal System. Your Department Staff account has been created.</p>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px;margin:14px 0;">
            <div><strong>Email:</strong> ${emailDemo}</div>
            <div><strong>Temporary Password:</strong> <code>${tempPassword}</code></div>
            <div><strong>Assigned Role:</strong> Department Staff</div>
            <div><strong>Department:</strong> ${departmentId}</div>
          </div>
          <p style="color:#991b1b;font-weight:600;">IMPORTANT SECURITY INSTRUCTIONS:</p>
          <p>This is a one-time temporary password. You must log in and immediately create your new personal password before accessing your dashboard.</p>
          <p style="color:#64748b;font-size:12px;">Regards,<br/>Samadhan Setu Administration Team</p>
        </div>
      </div>`,
    });

    if (mailRes.ok) {
      emailDelivery = "SENT";
      await db
        .prepare("UPDATE users SET is_active = 1, account_status = 'Active' WHERE user_id = ?")
        .run(createdUserId);
    } else {
      emailDelivery = "FAILED";
      emailError = mailRes.error;
    }
  }

  const row = (await db
    .prepare(
      `SELECT s.*, d.department_name
       FROM department_staff_members s
       LEFT JOIN departments d ON d.department_id = s.department_id
       WHERE s.staff_id = ?`
    )
    .get(staffId)) as Record<string, unknown>;

  invalidateAllOperationalCaches();
  return NextResponse.json(
    {
      ok: true,
      item: mapStaffRow(row),
      userId: createdUserId,
      mustChangePassword: Boolean(createdUserId),
      emailDelivery,
      emailError,
    },
    { status: 201 }
  );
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

  const db = await getDb();
  const current = (await db
    .prepare("SELECT * FROM department_staff_members WHERE staff_id = ? LIMIT 1")
    .get(staffId)) as Record<string, unknown> | undefined;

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

  await db.prepare(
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

  const updated = (await db
    .prepare(
      `SELECT s.*, d.department_name
       FROM department_staff_members s
       LEFT JOIN departments d ON d.department_id = s.department_id
       WHERE s.staff_id = ?`
    )
    .get(staffId)) as Record<string, unknown>;

  invalidateAllOperationalCaches();
  return NextResponse.json({ ok: true, item: mapStaffRow(updated) });
}
