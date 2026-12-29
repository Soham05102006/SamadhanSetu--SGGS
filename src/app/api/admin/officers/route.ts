import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { listSupervisedOfficers } from "@/lib/admin-service";
import { DEFAULT_OFFICER_PERMISSIONS, getSessionContext, listDemoAccounts, parseOfficerPermissions, ROLE_LABELS } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { recordSystemAuditEvent } from "@/lib/grievance-service";
import { deliverSingleEmail } from "@/lib/notification-service";
import { hashPasswordScrypt } from "@/lib/password-utils";
import { invalidateAllOperationalCaches } from "@/lib/server-cache";
import { rebalanceCategoryOfficerComplaints } from "@/lib/category-assignment";
import type { OfficerPermissions, UserRole } from "@/lib/types";

function generateSecureTempPassword(): string {
  const raw = crypto.randomBytes(9).toString("base64url");
  return `Sm#${raw}9!`;
}

async function sendOfficerWelcomeEmail(params: {
  email: string;
  fullName: string;
  tempPassword: string;
  roleLabel: string;
  departmentName?: string | null;
}) {
  const subject = "Welcome to Samadhan Setu – Your Account Credentials";
  const text = [
    `Dear ${params.fullName},`,
    "",
    "Welcome to Samadhan Setu – Digital Grievance Redressal System.",
    "",
    "Your account has been successfully created by the administrator.",
    "",
    "Your login details:",
    `- Email: ${params.email}`,
    `- Temporary Password: ${params.tempPassword}`,
    `- Assigned Role: ${params.roleLabel}`,
    ...(params.departmentName ? [`- Department: ${params.departmentName}`] : []),
    "",
    "IMPORTANT SECURITY INSTRUCTIONS:",
    "This is a one-time temporary password.",
    "You must log in and immediately create your new personal password before accessing your dashboard.",
    "Your account will remain restricted until your password is successfully changed.",
    "Please do not share your temporary password with anyone.",
    "",
    "Regards,",
    "Samadhan Setu Administration Team",
  ].join("\n");

  const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
    <div style="background:#142B49;color:#fff;padding:16px 20px;font-weight:700;">Welcome to Samadhan Setu – Your Account Credentials</div>
    <div style="padding:20px;font-size:14px;line-height:1.55;color:#1e293b;">
      <p>Dear ${params.fullName},</p>
      <p>Welcome to Samadhan Setu – Digital Grievance Redressal System. Your account has been successfully created by the administrator.</p>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px;margin:14px 0;">
        <div><strong>Email:</strong> ${params.email}</div>
        <div><strong>Temporary Password:</strong> <code>${params.tempPassword}</code></div>
        <div><strong>Assigned Role:</strong> ${params.roleLabel}</div>
        ${params.departmentName ? `<div><strong>Department:</strong> ${params.departmentName}</div>` : ""}
      </div>
      <p style="color:#991b1b;font-weight:600;">IMPORTANT SECURITY INSTRUCTIONS:</p>
      <p>This is a one-time temporary password. You must log in and immediately create your new personal password before accessing your dashboard. Your account will remain restricted until your password is successfully changed.</p>
      <p style="color:#64748b;font-size:12px;">Regards,<br/>Samadhan Setu Administration Team</p>
    </div>
  </div>`;

  return deliverSingleEmail({ to: params.email, subject, text, html });
}

export async function GET(req: Request) {
  const session = await getSessionContext();
  if (session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden: explicit Admin role required." }, { status: 403 });
  }
  const { searchParams } = new URL(req.url);
  const res = await listSupervisedOfficers(session, {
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
    role?: "DEPT_OFFICER" | "CATEGORY_OFFICER" | "DEPT_STAFF" | "ADMIN";
    departmentIds?: string[];
    categoryIds?: string[];
    assignedRegion?: string;
    designation?: string;
    permissions?: Partial<OfficerPermissions>;
  };

  const fullName = String(body.fullName ?? "").trim();
  const emailDemo = String(body.emailDemo ?? "").trim().toLowerCase();
  const role: UserRole =
    body.role === "CATEGORY_OFFICER" || body.role === "DEPT_STAFF" || body.role === "ADMIN"
      ? body.role
      : "DEPT_OFFICER";

  if (!fullName || !emailDemo || !emailDemo.includes("@")) {
    return NextResponse.json({ error: "Valid fullName and email address are required." }, { status: 400 });
  }

  const db = await getDb();
  const dup = await db.prepare("SELECT user_id FROM users WHERE LOWER(email_demo) = LOWER(?)").get(emailDemo);
  if (dup) {
    return NextResponse.json({ error: "An account with this email already exists." }, { status: 409 });
  }

  const prefix =
    role === "DEPT_OFFICER"
      ? "OFF"
      : role === "CATEGORY_OFFICER"
        ? "CAT"
        : role === "DEPT_STAFF"
          ? "STF"
          : "ADM";
  const userId = `USR-${prefix}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
  const now = new Date();
  const nowIso = now.toISOString();
  const tempExpiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
  const tempPassword = generateSecureTempPassword();
  const passwordHash = hashPasswordScrypt(tempPassword);
  const perms: OfficerPermissions = {
    ...DEFAULT_OFFICER_PERMISSIONS,
    ...(body.permissions ?? {}),
  };

  await db.transaction(async (tx) => {
    await tx.prepare(
      `INSERT INTO users (
         user_id, email_demo, full_name, role, preferred_language, must_change_password,
         password_hash, password_updated_at, temp_password_expires_at,
         is_active, account_status, assigned_region, designation, permissions_json, created_at
       ) VALUES (?, ?, ?, ?, 'en', 1, ?, ?, ?, 0, 'Pending Activation', ?, ?, ?, ?)`
    ).run(
      userId,
      emailDemo,
      fullName,
      role,
      passwordHash,
      nowIso,
      tempExpiresAt,
      body.assignedRegion?.trim() || "All Talukas",
      body.designation?.trim() || ROLE_LABELS[role] || "Department Officer",
      JSON.stringify(perms),
      nowIso
    );

    const ins = tx.prepare(
      "INSERT INTO staff_assignments (assignment_id, user_id, department_id, category_id, is_primary, created_at) VALUES (?, ?, ?, ?, 1, ?)"
    );
    for (const d of body.departmentIds ?? []) {
      await ins.run(`ASN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, userId, d, null, nowIso);
    }
    for (const c of body.categoryIds ?? []) {
      await ins.run(`ASN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, userId, null, c, nowIso);
    }
  });

  const emailRes = await sendOfficerWelcomeEmail({
    email: emailDemo,
    fullName,
    tempPassword,
    roleLabel: ROLE_LABELS[role] ?? role,
    departmentName: body.departmentIds?.[0] ?? null,
  });

  if (emailRes.ok) {
    await db
      .prepare("UPDATE users SET is_active = 1, account_status = 'Active' WHERE user_id = ?")
      .run(userId);
    if (role === "CATEGORY_OFFICER" && (body.categoryIds ?? []).length > 0) {
      await rebalanceCategoryOfficerComplaints(db, body.categoryIds);
    }
  }

  await recordSystemAuditEvent({
    module: "OFFICER_ACCOUNTS",
    targetId: userId,
    session,
    action: "CREATE_OFFICER_ACCOUNT",
    reason: `Created ${role} account ${fullName} (Welcome email: ${emailRes.ok ? "SENT" : "FAILED"})`,
    details: {
      emailDemo,
      departmentIds: body.departmentIds ?? [],
      categoryIds: body.categoryIds ?? [],
      mustChangePassword: true,
      provisioningStatus: emailRes.ok ? "ACTIVE_PENDING_PASSWORD_CHANGE" : "EMAIL_FAILED",
    },
  });

  invalidateAllOperationalCaches();
  return NextResponse.json(
    {
      ok: true,
      userId,
      mustChangePassword: true,
      provisioningStatus: emailRes.ok ? "ACTIVE_PENDING_PASSWORD_CHANGE" : "EMAIL_FAILED",
      emailError: emailRes.ok ? null : emailRes.error,
      accounts: await listDemoAccounts(),
    },
    { status: 201 }
  );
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

  const db = await getDb();
  const row = (await db
    .prepare(
      "SELECT user_id, full_name, email_demo, role, is_active, account_status, assigned_region, designation, permissions_json FROM users WHERE user_id = ?"
    )
    .get(body.userId)) as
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
  const affectedCategoryIds = new Set<string>();
  await db.transaction(async (tx) => {
    await tx.prepare(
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

    if (row.role === "CATEGORY_OFFICER") {
      const existingCats = (await tx
        .prepare("SELECT category_id FROM staff_assignments WHERE user_id = ? AND category_id IS NOT NULL")
        .all(body.userId)) as Array<{ category_id: string }>;
      for (const item of existingCats) affectedCategoryIds.add(item.category_id);
      for (const cid of body.categoryIds ?? []) affectedCategoryIds.add(cid);
    }

    if (body.departmentIds !== undefined || body.categoryIds !== undefined) {
      const existingAssigns = (await tx
        .prepare("SELECT department_id, category_id FROM staff_assignments WHERE user_id = ?")
        .all(body.userId)) as Array<{ department_id: string | null; category_id: string | null }>;
      const nextDepts =
        body.departmentIds ?? existingAssigns.map((a) => a.department_id).filter(Boolean) as string[];
      const nextCats =
        body.categoryIds ?? existingAssigns.map((a) => a.category_id).filter(Boolean) as string[];

      await tx.prepare("DELETE FROM staff_assignments WHERE user_id = ?").run(body.userId);
      const ins = tx.prepare(
        "INSERT INTO staff_assignments (assignment_id, user_id, department_id, category_id, is_primary, created_at) VALUES (?, ?, ?, ?, 1, ?)"
      );
      for (const d of nextDepts) {
        await ins.run(`ASN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, body.userId, d, null, now);
      }
      for (const c of nextCats) {
        await ins.run(`ASN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, body.userId, null, c, now);
      }
    }

    if (
      row.role === "CATEGORY_OFFICER" &&
      affectedCategoryIds.size > 0 &&
      (nextActive !== row.is_active || nextAccountStatus !== prevStatus || body.categoryIds !== undefined)
    ) {
      await rebalanceCategoryOfficerComplaints(tx, Array.from(affectedCategoryIds));
    }
  });

  await recordSystemAuditEvent({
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
  return NextResponse.json({ ok: true, accounts: await listDemoAccounts() });
}
