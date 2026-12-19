import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { canAccessGrievance, getSessionContext } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { recordSystemAuditEvent } from "@/lib/grievance-service";
import { invalidateAllOperationalCaches } from "@/lib/server-cache";

const ALLOWED_BULK_STATUSES = new Set([
  "Submitted",
  "Under Operator Review",
  "Forwarded to Officer",
  "In Progress",
  "Grievance Officer Review",
  "Returned for Correction",
  "Resolved",
  "Closed",
]);

export async function POST(req: Request) {
  const session = await getSessionContext();
  if (session.role === "CITIZEN") {
    return NextResponse.json(
      { error: "Forbidden: Staff or Admin role required for bulk operations." },
      { status: 403 }
    );
  }
  if (session.isSupervisory && session.readOnly) {
    return NextResponse.json(
      { error: "Read-only Admin Supervisory Mode: return to Admin to run bulk updates." },
      { status: 403 }
    );
  }

  const body = (await req.json()) as {
    grievanceIds?: string[];
    action?: "ASSIGN_DEPARTMENT" | "SET_PRIORITY" | "SET_STATUS" | "ACCEPT_CASE" | "QUARANTINE_SPAM";
    departmentId?: string;
    priority?: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
    newStatus?: string;
    reason?: string;
  };

  if (body.action === "ASSIGN_DEPARTMENT" && session.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Forbidden: Admin role required to bulk-reassign departments." },
      { status: 403 }
    );
  }

  const ids = Array.from(new Set((body.grievanceIds ?? []).map((s) => s.trim()).filter(Boolean))).slice(0, 50);
  const reason = (body.reason ?? "").trim() || "Updated in bulk by officer.";

  if (ids.length === 0) {
    return NextResponse.json({ error: "Select at least one grievance." }, { status: 400 });
  }

  const db = getDb();
  const now = new Date().toISOString();

  // Verify access scope for every grievance before mutating anything
  const checkStmt = db.prepare(
    "SELECT grievance_id, department_id, category_id, sensitive FROM grievances WHERE grievance_id = ?"
  );
  for (const gid of ids) {
    const row = checkStmt.get(gid) as
      | { grievance_id: string; department_id: string; category_id: string; sensitive: number }
      | undefined;
    if (!row) {
      return NextResponse.json({ error: `Grievance ${gid} not found.` }, { status: 404 });
    }
    if (
      !canAccessGrievance(session, {
        department_id: String(row.department_id),
        category_id: String(row.category_id),
        sensitive: Boolean(row.sensitive),
      })
    ) {
      return NextResponse.json(
        { error: `Forbidden: ${gid} is outside your department or category scope.` },
        { status: 403 }
      );
    }
  }

  if (body.action === "ASSIGN_DEPARTMENT") {
    const dept = body.departmentId
      ? (db.prepare("SELECT department_id FROM departments WHERE department_id = ?").get(body.departmentId) as
          | { department_id: string }
          | undefined)
      : undefined;
    if (!dept) {
      return NextResponse.json({ error: "Valid target departmentId is required." }, { status: 400 });
    }
  }
  if (body.action === "SET_PRIORITY" && !["CRITICAL", "HIGH", "MEDIUM", "LOW"].includes(String(body.priority))) {
    return NextResponse.json({ error: "Valid priority is required." }, { status: 400 });
  }
  if (body.action === "SET_STATUS" && !ALLOWED_BULK_STATUSES.has(String(body.newStatus))) {
    return NextResponse.json({ error: "Valid target status is required." }, { status: 400 });
  }

  db.exec("BEGIN TRANSACTION");
  try {
    const insAudit = db.prepare(
      `INSERT INTO audit_events (
        event_id, grievance_id, actor_type, actor_role, actor_name,
        action, explanation, evidence_json, policy_rationale, created_at
      ) VALUES (?, ?, 'HUMAN', ?, ?, ?, ?, '[]', ?, ?)`
    );

    for (const gid of ids) {
      if (body.action === "ASSIGN_DEPARTMENT" && body.departmentId) {
        db.prepare("UPDATE grievances SET department_id = ?, updated_at = ? WHERE grievance_id = ?").run(
          body.departmentId,
          now,
          gid
        );
        insAudit.run(
          `AUD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          gid,
          session.role,
          session.actorName,
          "BULK_ASSIGN_DEPARTMENT",
          `Bulk reassigned to ${body.departmentId}: ${reason}`,
          "Admin bulk department reassignment",
          now
        );
      } else if (body.action === "SET_PRIORITY" && body.priority) {
        db.prepare("UPDATE grievances SET priority = ?, updated_at = ? WHERE grievance_id = ?").run(
          body.priority,
          now,
          gid
        );
        insAudit.run(
          `AUD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          gid,
          session.role,
          session.actorName,
          "BULK_SET_PRIORITY",
          `Bulk priority updated to ${body.priority}: ${reason}`,
          "Staff bulk priority update",
          now
        );
      } else if (body.action === "SET_STATUS" && body.newStatus) {
        db.prepare(
          "UPDATE grievances SET status = ?, updated_at = ? WHERE grievance_id = ? AND is_quarantined = 0"
        ).run(body.newStatus, now, gid);
        insAudit.run(
          `AUD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          gid,
          session.role,
          session.actorName,
          "BULK_SET_STATUS",
          `Bulk status changed to ${body.newStatus}: ${reason}`,
          "Staff bulk status update",
          now
        );
      } else if (body.action === "ACCEPT_CASE") {
        db.prepare(
          "UPDATE grievances SET status = 'In Progress', updated_at = ? WHERE grievance_id = ? AND status NOT IN ('Resolved','Closed') AND is_quarantined = 0"
        ).run(now, gid);
        insAudit.run(
          `AUD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          gid,
          session.role,
          session.actorName,
          "BULK_ACCEPT_CASE",
          `Bulk moved to In Progress: ${reason}`,
          "Staff bulk workflow update",
          now
        );
      } else if (body.action === "QUARANTINE_SPAM") {
        db.prepare(
          "UPDATE grievances SET is_quarantined = 1, status = 'Quarantined for Review', updated_at = ? WHERE grievance_id = ?"
        ).run(now, gid);
        insAudit.run(
          `AUD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          gid,
          session.role,
          session.actorName,
          "BULK_QUARANTINE_SPAM",
          `Bulk quarantined for human review: ${reason}`,
          "Preserved for human review (never deleted)",
          now
        );
      } else {
        db.exec("ROLLBACK");
        return NextResponse.json({ error: "Unsupported bulk action." }, { status: 400 });
      }
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  recordSystemAuditEvent({
    module: "BULK_GRIEVANCE_OPS",
    targetId: `${ids.length}_GRIEVANCES`,
    session,
    action: `BULK_${body.action}`,
    reason,
    details: {
      grievanceIds: ids,
      departmentId: body.departmentId,
      priority: body.priority,
      newStatus: body.newStatus,
    },
  });

  invalidateAllOperationalCaches();
  return NextResponse.json({ ok: true, updatedCount: ids.length });
}
