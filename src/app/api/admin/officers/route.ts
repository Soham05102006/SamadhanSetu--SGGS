import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { listSupervisedOfficers } from "@/lib/admin-service";
import { DEFAULT_OFFICER_PERMISSIONS, getSessionContext, listDemoAccounts, parseOfficerPermissions } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { recordSystemAuditEvent } from "@/lib/grievance-service";
import { invalidateAllOperationalCaches } from "@/lib/server-cache";
import type { OfficerPermissions } from "@/lib/types";

export async function GET(req: Request) {
  const session = await getSessionContext();
  if (session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden: explicit Admin role required." }, { status: 403 });
  }
  const { searchParams } = new URL(req.url);
  const res = listSupervisedOfficers(session, {
    q: searchParams.get("q") ?? undefined,
    role: searchParams.get("role") ?? undefined,
    status: searchParams.get("status") ?? undefined,
    departmentId: searchParams.get("departmentId") ?? undefined,
    region: searchParams.get("region") ?? undefined,
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  if (session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden: explicit Admin role required." }, { status: 403 });
  }

  const body = (await req.json()) as {
    fullName?: string;
    emailDemo?: string;
    role?: "DEPT_OFFICER" | "CATEGORY_OFFICER";
    departmentIds?: string[];
    categoryIds?: string[];
    assignedRegion?: string;
    designation?: string;
    permissions?: Partial<OfficerPermissions>;
  };

  const fullName = String(body.fullName ?? "").trim();
  const emailDemo = String(body.emailDemo ?? "").trim().toLowerCase();
  const role = body.role === "CATEGORY_OFFICER" ? "CATEGORY_OFFICER" : "DEPT_OFFICER";

  if (!fullName || !emailDemo) {
    return NextResponse.json({ error: "fullName and emailDemo are required." }, { status: 400 });
  }

  const db = getDb();
  const dup = db.prepare("SELECT user_id FROM users WHERE email_demo = ?").get(emailDemo);
  if (dup) {
    return NextResponse.json({ error: "An account with this demo email already exists." }, { status: 409 });
  }

  const userId = `USR-${role === "DEPT_OFFICER" ? "OFF" : "CAT"}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
  const now = new Date().toISOString();
  const perms: OfficerPermissions = {
    ...DEFAULT_OFFICER_PERMISSIONS,
    ...(body.permissions ?? {}),
  };

  db.exec("BEGIN TRANSACTION");
  try {
    db.prepare(
      `INSERT INTO users (
         user_id, email_demo, full_name, role, preferred_language, must_change_password,
         is_active, assigned_region, designation, permissions_json, created_at
       ) VALUES (?, ?, ?, ?, 'en', 0, 1, ?, ?, ?, ?)`
    ).run(
      userId,
      emailDemo,
      fullName,
      role,
      body.assignedRegion?.trim() || "All Talukas",
      body.designation?.trim() || (role === "DEPT_OFFICER" ? "Department Officer" : "Category Grievance Officer"),
      JSON.stringify(perms),
      now
    );

    const ins = db.prepare(
      "INSERT INTO staff_assignments (assignment_id, user_id, department_id, category_id, is_primary, created_at) VALUES (?, ?, ?, ?, 1, ?)"
    );
    for (const d of body.departmentIds ?? []) {
      ins.run(`ASN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, userId, d, null, now);
    }
    for (const c of body.categoryIds ?? []) {
      ins.run(`ASN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, userId, null, c, now);
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  recordSystemAuditEvent({
    module: "OFFICER_ACCOUNTS",
    targetId: userId,
    session,
    action: "CREATE_OFFICER_ACCOUNT",
    reason: `Created ${role} account ${fullName}`,
    details: {
      emailDemo,
      departmentIds: body.departmentIds ?? [],
      categoryIds: body.categoryIds ?? [],
      assignedRegion: body.assignedRegion ?? "All Talukas",
    },
  });

  invalidateAllOperationalCaches();
  return NextResponse.json({ ok: true, userId, accounts: listDemoAccounts() }, { status: 201 });
}

export async function PATCH(req: Request) {
  const session = await getSessionContext();
  if (session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden: explicit Admin role required." }, { status: 403 });
  }

  const body = (await req.json()) as {
    userId?: string;
    fullName?: string;
    emailDemo?: string;
    isActive?: boolean;
    accountStatus?: "Active" | "Inactive" | "Suspended" | "On Leave" | "Deactivated";
    lastWorkingDay?: string | null;
    statusRemark?: string;
    assignedRegion?: string | null;
    designation?: string | null;
    departmentIds?: string[];
    categoryIds?: string[];
    permissions?: Partial<OfficerPermissions>;
  };
  if (!body.userId) {
    return NextResponse.json({ error: "userId is required." }, { status: 400 });
  }

  const ALLOWED_STATUSES = new Set(["Active", "Inactive", "Suspended", "On Leave", "Deactivated"]);
  if (body.accountStatus !== undefined) {
    if (!ALLOWED_STATUSES.has(body.accountStatus)) {
      return NextResponse.json({ error: "Invalid officer status value." }, { status: 400 });
    }
    if (!body.statusRemark || !body.statusRemark.trim()) {
      return NextResponse.json({ error: "A remark is mandatory when updating officer status." }, { status: 400 });
    }
  }

  const db = getDb();
  const row = db
    .prepare(
      "SELECT user_id, full_name, email_demo, role, is_active, account_status, assigned_region, designation, permissions_json FROM users WHERE user_id = ?"
    )
    .get(body.userId) as
    | {
        user_id: string;
        full_name: string;
        email_demo: string;
        role: string;
        is_active: number;
        account_status: string | null;
        assigned_region: string | null;
        designation: string | null;
        permissions_json: string | null;
      }
    | undefined;

  if (!row || (row.role !== "DEPT_OFFICER" && row.role !== "CATEGORY_OFFICER")) {
    return NextResponse.json({ error: "Officer account not found." }, { status: 404 });
  }

  const prevStatus = row.account_status || (row.is_active ? "Active" : "Inactive");
  const nextAccountStatus =
    body.accountStatus !== undefined
      ? body.accountStatus
      : body.isActive !== undefined
        ? body.isActive
          ? "Active"
          : "Deactivated"
        : prevStatus;

  const nextName = body.fullName?.trim() || row.full_name;
  const nextEmail = body.emailDemo?.trim().toLowerCase() || row.email_demo;
  const nextActive =
    body.accountStatus !== undefined
      ? body.accountStatus === "Active" || body.accountStatus === "On Leave"
        ? 1
        : 0
      : body.isActive !== undefined
        ? body.isActive
          ? 1
          : 0
        : row.is_active;
  const nextRegion = body.assignedRegion !== undefined ? (body.assignedRegion?.trim() || null) : row.assigned_region;
  const nextDesignation = body.designation !== undefined ? (body.designation?.trim() || null) : row.designation;
  const existingPerms = parseOfficerPermissions(row.permissions_json);
  const nextPerms: OfficerPermissions = body.permissions
    ? { ...existingPerms, ...body.permissions }
    : existingPerms;

  const now = new Date().toISOString();
  db.exec("BEGIN TRANSACTION");
  try {
    db.prepare(
      `UPDATE users
       SET full_name = ?, email_demo = ?, is_active = ?, account_status = ?, assigned_region = ?, designation = ?, permissions_json = ?
       WHERE user_id = ?`
    ).run(
      nextName,
      nextEmail,
      nextActive,
      nextAccountStatus,
      nextRegion,
      nextDesignation,
      JSON.stringify(nextPerms),
      body.userId
    );

    if (body.departmentIds !== undefined || body.categoryIds !== undefined) {
      const existingAssigns = db
        .prepare("SELECT department_id, category_id FROM staff_assignments WHERE user_id = ?")
        .all(body.userId) as Array<{ department_id: string | null; category_id: string | null }>;
      const nextDepts =
        body.departmentIds ?? existingAssigns.map((a) => a.department_id).filter(Boolean) as string[];
      const nextCats =
        body.categoryIds ?? existingAssigns.map((a) => a.category_id).filter(Boolean) as string[];

      db.prepare("DELETE FROM staff_assignments WHERE user_id = ?").run(body.userId);
      const ins = db.prepare(
        "INSERT INTO staff_assignments (assignment_id, user_id, department_id, category_id, is_primary, created_at) VALUES (?, ?, ?, ?, 1, ?)"
      );
      for (const d of nextDepts) {
        ins.run(`ASN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, body.userId, d, null, now);
      }
      for (const c of nextCats) {
        ins.run(`ASN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, body.userId, null, c, now);
      }
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  recordSystemAuditEvent({
    module: "OFFICER_ACCOUNTS",
    targetId: body.userId,
    session,
    action:
      body.accountStatus !== undefined
        ? "UPDATE_OFFICER_STATUS"
        : nextActive !== row.is_active
          ? nextActive
            ? "ACTIVATE_OFFICER"
            : "DEACTIVATE_OFFICER"
          : "UPDATE_OFFICER_PROFILE",
    reason:
      body.statusRemark?.trim() ||
      `Updated officer ${body.userId} (status=${nextAccountStatus}, active=${Boolean(nextActive)})`,
    details: {
      fullName: nextName,
      previousStatus: prevStatus,
      newStatus: nextAccountStatus,
      lastWorkingDay: body.lastWorkingDay?.trim() || null,
      assignedRegion: nextRegion,
      permissionsChanged: Boolean(body.permissions),
      assignmentsChanged: body.departmentIds !== undefined || body.categoryIds !== undefined,
    },
  });

  invalidateAllOperationalCaches();
  return NextResponse.json({ ok: true, accounts: listDemoAccounts() });
}
