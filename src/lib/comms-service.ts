import crypto from "node:crypto";
import { getDb } from "./db";
import { recordSystemAuditEvent } from "./grievance-service";
import { REQUEST_STATUSES, type SessionContext, type UserRole } from "./types";

export function isAllowedRequestPair(senderRole: UserRole, recipientRole: UserRole): boolean {
  if (senderRole === "DEPT_OFFICER") {
    return recipientRole === "CATEGORY_OFFICER" || recipientRole === "ADMIN";
  }
  if (senderRole === "CATEGORY_OFFICER") {
    return recipientRole === "ADMIN" || recipientRole === "DEPT_OFFICER";
  }
  if (senderRole === "ADMIN") {
    return recipientRole === "CATEGORY_OFFICER" || recipientRole === "DEPT_OFFICER";
  }
  return false;
}

export function listInternalRequests(
  session: SessionContext,
  opts?: { box?: "all" | "inbox" | "sent"; status?: string; q?: string }
) {
  if (session.role === "CITIZEN" || !session.userId) {
    return { ok: false as const, error: "Staff or Admin role required.", httpStatus: 403 as const };
  }
  const db = getDb();
  const conds: string[] = [];
  const params: (string | number)[] = [];

  if (opts?.box === "inbox") {
    conds.push("recipient_user_id = ?");
    params.push(session.userId);
  } else if (opts?.box === "sent") {
    conds.push("sender_user_id = ?");
    params.push(session.userId);
  } else if (session.role !== "ADMIN") {
    conds.push("(sender_user_id = ? OR recipient_user_id = ?)");
    params.push(session.userId, session.userId);
  }

  if (opts?.status && opts.status !== "ALL") {
    conds.push("status = ?");
    params.push(opts.status);
  }
  if (opts?.q?.trim()) {
    const term = `%${opts.q.trim()}%`;
    conds.push("(request_id LIKE ? OR subject LIKE ? OR description LIKE ? OR sender_name LIKE ? OR recipient_name LIKE ?)");
    params.push(term, term, term, term, term);
  }

  const where = conds.length > 0 ? `WHERE ${conds.join(" AND ")}` : "";
  const items = db
    .prepare(`SELECT * FROM internal_requests ${where} ORDER BY updated_at DESC LIMIT 100`)
    .all(...params) as Record<string, unknown>[];

  return { ok: true as const, items };
}

export function createInternalRequest(
  session: SessionContext,
  input: {
    subject: string;
    description: string;
    category: string;
    recipientUserId: string;
    priority?: string;
    relatedGrievanceId?: string;
    deadline?: string;
  }
) {
  if (session.role === "CITIZEN" || !session.userId) {
    return { ok: false as const, error: "Staff or Admin role required.", httpStatus: 403 as const };
  }
  if (session.isSupervisory && session.readOnly) {
    return {
      ok: false as const,
      error: "Read-only Admin Supervisory Mode: exit supervisory view to send requests.",
      httpStatus: 403 as const,
    };
  }
  const subject = input.subject.trim();
  const description = input.description.trim();
  if (!subject || !description) {
    return { ok: false as const, error: "Subject and description are required.", httpStatus: 400 as const };
  }

  const db = getDb();
  const recipient = db
    .prepare("SELECT user_id, full_name, role, is_active FROM users WHERE user_id = ?")
    .get(input.recipientUserId) as
    | { user_id: string; full_name: string; role: string; is_active: number }
    | undefined;

  if (!recipient || !recipient.is_active) {
    return { ok: false as const, error: "Active recipient account not found.", httpStatus: 404 as const };
  }

  const recipientRole = recipient.role as UserRole;
  if (!isAllowedRequestPair(session.role, recipientRole)) {
    return {
      ok: false as const,
      error: `Role '${session.role}' cannot send requests to '${recipientRole}'.`,
      httpStatus: 403 as const,
    };
  }

  const requestId = `REQ-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const now = new Date().toISOString();
  const priority = ["CRITICAL", "HIGH", "MEDIUM", "LOW"].includes(String(input.priority))
    ? String(input.priority)
    : "MEDIUM";

  db.prepare(
    `INSERT INTO internal_requests (
      request_id, subject, description, category,
      sender_user_id, sender_role, sender_name,
      recipient_user_id, recipient_role, recipient_name,
      priority, related_grievance_id, deadline, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?)`
  ).run(
    requestId,
    subject,
    description,
    input.category || "General Request",
    session.userId,
    session.role,
    session.actorName,
    recipient.user_id,
    recipientRole,
    recipient.full_name,
    priority,
    input.relatedGrievanceId?.trim() || null,
    input.deadline?.trim() || null,
    now,
    now
  );

  db.prepare(
    `INSERT INTO internal_request_messages (
      message_id, request_id, sender_user_id, sender_role, sender_name, body, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    `MSG-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    requestId,
    session.userId,
    session.role,
    session.actorName,
    description,
    now
  );

  recordSystemAuditEvent({
    module: "INTERNAL_REQUESTS",
    targetId: requestId,
    session,
    action: "CREATE_INTERNAL_REQUEST",
    reason: `Sent ${input.category} request to ${recipient.full_name} (${recipientRole})`,
    details: { recipientUserId: recipient.user_id, priority, relatedGrievanceId: input.relatedGrievanceId || null },
  });

  return { ok: true as const, requestId };
}

export function getInternalRequestDetail(session: SessionContext, requestId: string) {
  if (session.role === "CITIZEN" || !session.userId) {
    return { ok: false as const, error: "Staff or Admin role required.", httpStatus: 403 as const };
  }
  const db = getDb();
  const reqRow = db
    .prepare("SELECT * FROM internal_requests WHERE request_id = ?")
    .get(requestId) as Record<string, unknown> | undefined;
  if (!reqRow) {
    return { ok: false as const, error: "Request not found.", httpStatus: 404 as const };
  }

  const isParticipant =
    String(reqRow.sender_user_id) === session.userId ||
    String(reqRow.recipient_user_id) === session.userId;
  if (!isParticipant && session.role !== "ADMIN") {
    return {
      ok: false as const,
      error: "Forbidden: only sender, recipient, or Admin can access this request.",
      httpStatus: 403 as const,
    };
  }

  const messages = db
    .prepare("SELECT * FROM internal_request_messages WHERE request_id = ? ORDER BY created_at ASC")
    .all(requestId) as Record<string, unknown>[];

  return { ok: true as const, request: reqRow, messages };
}

export function replyOrUpdateInternalRequest(
  session: SessionContext,
  requestId: string,
  input: { replyText?: string; status?: string }
) {
  const detail = getInternalRequestDetail(session, requestId);
  if (!detail.ok) return detail;
  if (session.isSupervisory && session.readOnly) {
    return {
      ok: false as const,
      error: "Read-only Admin Supervisory Mode: cannot reply or update requests.",
      httpStatus: 403 as const,
    };
  }

  const db = getDb();
  const now = new Date().toISOString();

  if (input.replyText?.trim()) {
    db.prepare(
      `INSERT INTO internal_request_messages (
        message_id, request_id, sender_user_id, sender_role, sender_name, body, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `MSG-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      requestId,
      session.userId!,
      session.role,
      session.actorName,
      input.replyText.trim(),
      now
    );
  }

  let nextStatus = String(detail.request.status);
  if (input.status && (REQUEST_STATUSES as readonly string[]).includes(input.status)) {
    nextStatus = input.status;
  } else if (input.replyText?.trim() && nextStatus === "Pending") {
    nextStatus = "Responded";
  }

  db.prepare("UPDATE internal_requests SET status = ?, updated_at = ? WHERE request_id = ?").run(
    nextStatus,
    now,
    requestId
  );

  recordSystemAuditEvent({
    module: "INTERNAL_REQUESTS",
    targetId: requestId,
    session,
    action: "UPDATE_INTERNAL_REQUEST",
    reason: `Updated status to ${nextStatus}${input.replyText?.trim() ? " with reply" : ""}`,
  });

  return getInternalRequestDetail(session, requestId);
}

export function listOfficialCommunications(
  session: SessionContext,
  opts?: { box?: "inbox" | "sent" | "unread" | "archived" | "announcements"; q?: string }
) {
  if (session.role === "CITIZEN" || !session.userId) {
    return { ok: false as const, error: "Staff or Admin role required.", httpStatus: 403 as const };
  }
  const db = getDb();
  const conds: string[] = [];
  const params: (string | number)[] = [];

  if (opts?.box === "sent") {
    conds.push("sender_user_id = ?");
    params.push(session.userId);
  } else if (opts?.box === "announcements") {
    conds.push("comm_type = 'ANNOUNCEMENT'");
  } else if (opts?.box === "archived") {
    conds.push("is_archived = 1 AND (recipient_user_id = ? OR sender_user_id = ? OR comm_type = 'ANNOUNCEMENT')");
    params.push(session.userId, session.userId);
  } else if (opts?.box === "unread") {
    conds.push("is_read = 0 AND is_archived = 0 AND (recipient_user_id = ? OR comm_type = 'ANNOUNCEMENT')");
    params.push(session.userId);
  } else {
    // inbox
    conds.push("is_archived = 0 AND (recipient_user_id = ? OR comm_type = 'ANNOUNCEMENT')");
    params.push(session.userId);
  }

  if (opts?.q?.trim()) {
    const term = `%${opts.q.trim()}%`;
    conds.push("(subject LIKE ? OR body LIKE ? OR sender_name LIKE ?)");
    params.push(term, term, term);
  }

  const where = conds.length > 0 ? `WHERE ${conds.join(" AND ")}` : "";
  const items = db
    .prepare(`SELECT * FROM official_communications ${where} ORDER BY created_at DESC LIMIT 100`)
    .all(...params) as Record<string, unknown>[];

  return { ok: true as const, items };
}

export function sendOfficialCommunication(
  session: SessionContext,
  input: {
    commType: "DIRECT" | "ANNOUNCEMENT";
    subject: string;
    body: string;
    recipientUserId?: string;
    departmentId?: string;
    parentCommId?: string;
  }
) {
  if (session.role === "CITIZEN" || !session.userId) {
    return { ok: false as const, error: "Staff or Admin role required.", httpStatus: 403 as const };
  }
  if (session.isSupervisory && session.readOnly) {
    return {
      ok: false as const,
      error: "Read-only Admin Supervisory Mode: cannot send official communications.",
      httpStatus: 403 as const,
    };
  }
  const subject = input.subject.trim();
  const body = input.body.trim();
  if (!subject || !body) {
    return { ok: false as const, error: "Subject and message body are required.", httpStatus: 400 as const };
  }

  if (input.commType === "ANNOUNCEMENT" && session.role !== "ADMIN") {
    return {
      ok: false as const,
      error: "Forbidden: only Admin may publish official announcements.",
      httpStatus: 403 as const,
    };
  }

  const db = getDb();
  let recipientUserId: string | null = null;
  let recipientRole: string | null = null;

  if (input.commType === "DIRECT") {
    if (!input.recipientUserId) {
      return { ok: false as const, error: "Recipient user is required for direct messages.", httpStatus: 400 as const };
    }
    const rec = db
      .prepare("SELECT user_id, role, is_active FROM users WHERE user_id = ?")
      .get(input.recipientUserId) as { user_id: string; role: string; is_active: number } | undefined;
    if (!rec || !rec.is_active) {
      return { ok: false as const, error: "Active recipient not found.", httpStatus: 404 as const };
    }
    if (rec.role === "CITIZEN") {
      return { ok: false as const, error: "Internal communications are for staff/admin only.", httpStatus: 400 as const };
    }
    recipientUserId = rec.user_id;
    recipientRole = rec.role;
  }

  const commId = `COM-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO official_communications (
      comm_id, comm_type, subject, body,
      sender_user_id, sender_role, sender_name,
      recipient_user_id, recipient_role, department_id,
      is_read, is_archived, parent_comm_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`
  ).run(
    commId,
    input.commType,
    subject,
    body,
    session.userId,
    session.role,
    session.actorName,
    recipientUserId,
    recipientRole,
    input.departmentId?.trim() || null,
    input.parentCommId?.trim() || null,
    now
  );

  recordSystemAuditEvent({
    module: "OFFICIAL_COMMUNICATIONS",
    targetId: commId,
    session,
    action: input.commType === "ANNOUNCEMENT" ? "PUBLISH_ANNOUNCEMENT" : "SEND_DIRECT_COMM",
    reason: `Sent ${input.commType}: ${subject}`,
  });

  return { ok: true as const, commId };
}

export function updateCommunicationFlags(
  session: SessionContext,
  commId: string,
  input: { is_read?: boolean; is_archived?: boolean }
) {
  if (session.role === "CITIZEN" || !session.userId) {
    return { ok: false as const, error: "Staff or Admin role required.", httpStatus: 403 as const };
  }
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM official_communications WHERE comm_id = ?")
    .get(commId) as Record<string, unknown> | undefined;
  if (!row) {
    return { ok: false as const, error: "Communication not found.", httpStatus: 404 as const };
  }

  const allowed =
    String(row.recipient_user_id) === session.userId ||
    String(row.sender_user_id) === session.userId ||
    String(row.comm_type) === "ANNOUNCEMENT" ||
    session.role === "ADMIN";
  if (!allowed) {
    return { ok: false as const, error: "Forbidden.", httpStatus: 403 as const };
  }

  const nextRead = input.is_read !== undefined ? (input.is_read ? 1 : 0) : Number(row.is_read);
  const nextArch = input.is_archived !== undefined ? (input.is_archived ? 1 : 0) : Number(row.is_archived);
  db.prepare("UPDATE official_communications SET is_read = ?, is_archived = ? WHERE comm_id = ?").run(
    nextRead,
    nextArch,
    commId
  );
  return { ok: true as const };
}
