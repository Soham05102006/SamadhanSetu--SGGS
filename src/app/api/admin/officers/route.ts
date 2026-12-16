import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionContext, listDemoAccounts } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { recordSystemAuditEvent } from "@/lib/grievance-service";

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

  db.exec("BEGIN TRANSACTION");
  try {
    db.prepare(
      `INSERT INTO users (user_id, email_demo, full_name, role, preferred_language, must_change_password, is_active, created_at)
       VALUES (?, ?, ?, ?, 'en', 0, 1, ?)`
    ).run(userId, emailDemo, fullName, role, now);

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
    details: { emailDemo, departmentIds: body.departmentIds ?? [], categoryIds: body.categoryIds ?? [] },
  });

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
    isActive?: boolean;
  };
  if (!body.userId) {
    return NextResponse.json({ error: "userId is required." }, { status: 400 });
  }

  const db = getDb();
  const row = db
    .prepare("SELECT user_id, full_name, role, is_active FROM users WHERE user_id = ?")
    .get(body.userId) as { user_id: string; full_name: string; role: string; is_active: number } | undefined;

  if (!row || (row.role !== "DEPT_OFFICER" && row.role !== "CATEGORY_OFFICER")) {
    return NextResponse.json({ error: "Officer account not found." }, { status: 404 });
  }

  const nextName = body.fullName?.trim() || row.full_name;
  const nextActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : row.is_active;

  db.prepare("UPDATE users SET full_name = ?, is_active = ? WHERE user_id = ?").run(
    nextName,
    nextActive,
    body.userId
  );

  recordSystemAuditEvent({
    module: "OFFICER_ACCOUNTS",
    targetId: body.userId,
    session,
    action: nextActive !== row.is_active ? (nextActive ? "ACTIVATE_OFFICER" : "DEACTIVATE_OFFICER") : "UPDATE_OFFICER_PROFILE",
    reason: `Updated officer ${body.userId} (active=${Boolean(nextActive)})`,
  });

  return NextResponse.json({ ok: true, accounts: listDemoAccounts() });
}
