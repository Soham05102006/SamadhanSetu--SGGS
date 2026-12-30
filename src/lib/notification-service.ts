import crypto from "node:crypto";
import { sendEmailSmart } from "./mail-transport";
import { sendCitizenBrowserPush } from "./push-service";
import { getDb } from "./db";
import type { SessionContext } from "./types";

export type NotificationEventType =
  | "REGISTERED"
  | "ASSIGNED_OFFICER"
  | "FORWARDED_DEPT"
  | "DEPT_OFFICER_ASSIGNED"
  | "FIELD_TASK_ASSIGNED"
  | "FIELD_INSPECTION_COMPLETED"
  | "INFO_REQUESTED"
  | "INFO_REMINDER"
  | "INFO_FOLLOWUP"
  | "IN_PROGRESS"
  | "RESOLVED"
  | "REJECTED"
  | "REOPENED"
  | "ESCALATED"
  | "STATUS_UPDATED";

export interface EnqueueNotificationInput {
  grievanceId: string;
  eventType: NotificationEventType;
  previousStatus?: string | null;
  currentStatus: string;
  category: string;
  departmentName?: string | null;
  assignedAuthority?: string | null;
  summaryMessage: string;
  nextExpectedStep?: string | null;
  language?: string | null;
  citizenName?: string | null;
  citizenEmail?: string | null;
  citizenUserId?: string | null;
  idempotencyBucket?: string;
}

const EVENT_TITLES: Record<"en" | "hi" | "mr", Record<NotificationEventType, string>> = {
  en: {
    REGISTERED: "Grievance Successfully Registered",
    ASSIGNED_OFFICER: "Assigned to Grievance Officer",
    FORWARDED_DEPT: "Forwarded to Concerned Department",
    DEPT_OFFICER_ASSIGNED: "Departmental Officer Assigned",
    FIELD_TASK_ASSIGNED: "Field Inspection / Task Assigned",
    FIELD_INSPECTION_COMPLETED: "Field Inspection Completed",
    INFO_REQUESTED: "Additional Information Requested",
    INFO_REMINDER: "Reminder: Additional Information Needed",
    INFO_FOLLOWUP: "Follow-Up: Your Grievance Awaits Your Reply",
    IN_PROGRESS: "Grievance Marked as In Progress",
    RESOLVED: "Grievance Resolved",
    REJECTED: "Grievance Returned / Rejected",
    REOPENED: "Grievance Reopened for Review",
    ESCALATED: "Grievance Escalated",
    STATUS_UPDATED: "Update on Your Grievance",
  },
  hi: {
    REGISTERED: "शिकायत सफलतापूर्वक दर्ज",
    ASSIGNED_OFFICER: "शिकायत अधिकारी को सौंपी गई",
    FORWARDED_DEPT: "संबंधित विभाग को अग्रेषित",
    DEPT_OFFICER_ASSIGNED: "विभागीय अधिकारी नियुक्त",
    FIELD_TASK_ASSIGNED: "फील्ड निरीक्षण कार्य सौंपा गया",
    FIELD_INSPECTION_COMPLETED: "फील्ड निरीक्षण पूर्ण",
    INFO_REQUESTED: "अतिरिक्त जानकारी का अनुरोध",
    INFO_REMINDER: "अनुस्मारक: अतिरिक्त जानकारी आवश्यक",
    INFO_FOLLOWUP: "फॉलो-अप: आपकी शिकायत आपके उत्तर की प्रतीक्षा में है",
    IN_PROGRESS: "शिकायत पर कार्रवाई प्रगति पर",
    RESOLVED: "शिकायत का समाधान हो गया",
    REJECTED: "शिकायत अस्वीकृत / सुधार हेतु वापस",
    REOPENED: "शिकायत पुनः खोली गई",
    ESCALATED: "शिकायत उच्च स्तर पर भेजी गई",
    STATUS_UPDATED: "आपकी शिकायत पर नया अपडेट",
  },
  mr: {
    REGISTERED: "तक्रार यशस्वीरित्या नोंदवली",
    ASSIGNED_OFFICER: "तक्रार अधिकाऱ्याकडे सोपवली",
    FORWARDED_DEPT: "संबंधित विभागाकडे पाठवली",
    DEPT_OFFICER_ASSIGNED: "विभागीय अधिकारी नियुक्त",
    FIELD_TASK_ASSIGNED: "क्षेत्रीय तपासणी कार्य नियुक्त",
    FIELD_INSPECTION_COMPLETED: "क्षेत्रीय तपासणी पूर्ण",
    INFO_REQUESTED: "अतिरिक्त माहितीची विनंती",
    INFO_REMINDER: "स्मरणपत्र: अतिरिक्त माहिती आवश्यक",
    INFO_FOLLOWUP: "पाठपुरावा: तुमची तक्रार तुमच्या उत्तराच्या प्रतीक्षेत आहे",
    IN_PROGRESS: "तक्रारीवर कार्यवाही सुरू",
    RESOLVED: "तक्रारीचे निवारण झाले",
    REJECTED: "तक्रार नाकारली / दुरुस्तीसाठी परत",
    REOPENED: "तक्रार पुन्हा उघडली",
    ESCALATED: "तक्रार वरिष्ठांकडे पाठवली",
    STATUS_UPDATED: "तुमच्या तक्रारीवर नवीन अद्यतन",
  },
};

function normalizeLang(raw?: string | null): "en" | "hi" | "mr" {
  if (raw === "hi" || raw === "mr") return raw;
  return "en";
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildEmailContent(input: EnqueueNotificationInput, nowIso: string) {
  const lang = normalizeLang(input.language);
  const title = EVENT_TITLES[lang][input.eventType] ?? EVENT_TITLES[lang].STATUS_UPDATED;
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const trackUrl = `${appUrl}/citizen?tab=track&grievanceId=${encodeURIComponent(input.grievanceId)}`;
  const citizenGreetingName = input.citizenName?.trim() || (lang === "hi" ? "नागरिक" : lang === "mr" ? "नागरिक" : "Citizen");
  const formattedTime = new Date(nowIso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });

  const subject = `${title} – ${input.grievanceId} | Samadhan Setu`;

  const bodyText =
    lang === "hi"
      ? [
          `प्रिय ${citizenGreetingName},`,
          "",
          input.summaryMessage,
          "",
          "शिकायत विवरण:",
          `- शिकायत आईडी: ${input.grievanceId}`,
          `- श्रेणी: ${input.category}`,
          ...(input.previousStatus ? [`- पिछली स्थिति: ${input.previousStatus}`] : []),
          `- वर्तमान स्थिति: ${input.currentStatus}`,
          ...(input.departmentName ? [`- विभाग / अधिकारी: ${input.departmentName}${input.assignedAuthority ? ` (${input.assignedAuthority})` : ""}`] : []),
          `- अपडेट समय: ${formattedTime}`,
          ...(input.nextExpectedStep ? [`- अगला कदम: ${input.nextExpectedStep}`] : []),
          "",
          `अपनी शिकायत ट्रैक करें: ${trackUrl}`,
          "",
          "सादर,",
          "समाधान सेतु – डिजिटल शिकायत निवारण प्रणाली",
        ].join("\n")
      : lang === "mr"
        ? [
            `प्रिय ${citizenGreetingName},`,
            "",
            input.summaryMessage,
            "",
            "तक्रार तपशील:",
            `- तक्रार आयडी: ${input.grievanceId}`,
            `- प्रवर्ग: ${input.category}`,
            ...(input.previousStatus ? [`- मागील स्थिती: ${input.previousStatus}`] : []),
            `- सध्याची स्थिती: ${input.currentStatus}`,
            ...(input.departmentName ? [`- विभाग / अधिकारी: ${input.departmentName}${input.assignedAuthority ? ` (${input.assignedAuthority})` : ""}`] : []),
            `- अद्यतन वेळ: ${formattedTime}`,
            ...(input.nextExpectedStep ? [`- पुढील टप्पा: ${input.nextExpectedStep}`] : []),
            "",
            `तक्रार ट्रॅक करा: ${trackUrl}`,
            "",
            "आपला नम्र,",
            "समाधान सेतू – तक्रार निवारण प्रणाली",
          ].join("\n")
        : [
            `Dear ${citizenGreetingName},`,
            "",
            input.summaryMessage,
            "",
            "Complaint Details:",
            `- Grievance ID: ${input.grievanceId}`,
            `- Category: ${input.category}`,
            ...(input.previousStatus ? [`- Previous Status: ${input.previousStatus}`] : []),
            `- Current Status: ${input.currentStatus}`,
            ...(input.departmentName ? [`- Department / Authority: ${input.departmentName}${input.assignedAuthority ? ` (${input.assignedAuthority})` : ""}`] : []),
            `- Updated On: ${formattedTime}`,
            ...(input.nextExpectedStep ? [`- Next Expected Step: ${input.nextExpectedStep}`] : []),
            "",
            `Track your complaint: ${trackUrl}`,
            "",
            "Thank you for using Samadhan Setu.",
            "",
            "Regards,",
            "Samadhan Setu – Grievance Redressal System",
          ].join("\n");

  const bodyHtml = `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;color:#1e293b;">
      <div style="background:#142B49;color:#ffffff;padding:16px 20px;">
        <div style="font-size:12px;letter-spacing:0.5px;opacity:0.85;">SAMADHAN SETU • NANDED-WAGHALA</div>
        <div style="font-size:18px;font-weight:700;margin-top:4px;">${escapeHtml(title)}</div>
      </div>
      <div style="padding:20px;line-height:1.55;font-size:14px;">
        <p style="margin-top:0;">Dear ${escapeHtml(citizenGreetingName)},</p>
        <p>${escapeHtml(input.summaryMessage)}</p>
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:14px;margin:16px 0;font-size:13px;">
          <div><strong>Grievance ID:</strong> ${escapeHtml(input.grievanceId)}</div>
          <div><strong>Category:</strong> ${escapeHtml(input.category)}</div>
          ${input.previousStatus ? `<div><strong>Previous Status:</strong> ${escapeHtml(input.previousStatus)}</div>` : ""}
          <div><strong>Current Status:</strong> ${escapeHtml(input.currentStatus)}</div>
          ${input.departmentName ? `<div><strong>Department / Authority:</strong> ${escapeHtml(input.departmentName)}${input.assignedAuthority ? ` (${escapeHtml(input.assignedAuthority)})` : ""}</div>` : ""}
          <div><strong>Updated On:</strong> ${escapeHtml(formattedTime)}</div>
          ${input.nextExpectedStep ? `<div><strong>Next Expected Step:</strong> ${escapeHtml(input.nextExpectedStep)}</div>` : ""}
        </div>
        <p>
          <a href="${escapeHtml(trackUrl)}" style="display:inline-block;background:#C24A18;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600;font-size:13px;">
            Track Complaint Status
          </a>
        </p>
        <p style="color:#64748b;font-size:12px;margin-bottom:0;">
          Regards,<br/>Samadhan Setu – Grievance Redressal System
        </p>
      </div>
    </div>
  `;

  return { subject, bodyText, bodyHtml };
}

async function resolveCitizenRecipient(input: EnqueueNotificationInput): Promise<{
  email: string | null;
  name: string | null;
  language: "en" | "hi" | "mr";
  userId: string | null;
}> {
  const direct = input.citizenEmail?.trim();
  const directUserId = input.citizenUserId?.trim() || null;
  if (direct && direct.includes("@")) {
    let resolvedUserId = directUserId;
    if (!resolvedUserId) {
      const db = await getDb();
      const grvRow = (await db
        .prepare("SELECT citizen_user_id FROM grievances WHERE grievance_id = ? LIMIT 1")
        .get(input.grievanceId)) as { citizen_user_id?: string | null } | undefined;
      resolvedUserId = grvRow?.citizen_user_id ? String(grvRow.citizen_user_id) : null;
    }
    return {
      email: direct,
      name: input.citizenName?.trim() || null,
      language: normalizeLang(input.language),
      userId: resolvedUserId,
    };
  }
  const db = await getDb();
  const grv = (await db
    .prepare(
      `SELECT g.citizen_contact, g.citizen_name, g.citizen_user_id, g.language,
              u.email_demo, u.full_name, u.preferred_language
       FROM grievances g
       LEFT JOIN users u ON u.user_id = g.citizen_user_id
       WHERE g.grievance_id = ? LIMIT 1`
    )
    .get(input.grievanceId)) as Record<string, unknown> | undefined;

  const contact = grv?.citizen_contact ? String(grv.citizen_contact).trim() : "";
  const userEmail = grv?.email_demo ? String(grv.email_demo).trim() : "";
  const email = contact.includes("@") ? contact : userEmail.includes("@") ? userEmail : null;
  const userId = directUserId || (grv?.citizen_user_id ? String(grv.citizen_user_id) : null);
  const name =
    input.citizenName?.trim() ||
    (grv?.full_name ? String(grv.full_name) : grv?.citizen_name ? String(grv.citizen_name) : null);
  const language = normalizeLang(
    input.language ||
      (grv?.preferred_language ? String(grv.preferred_language) : grv?.language ? String(grv.language) : "en")
  );
  return { email, name, language, userId };
}

export async function enqueueCitizenStatusNotification(input: EnqueueNotificationInput): Promise<{
  queued: boolean;
  notificationId?: string;
  duplicate?: boolean;
}> {
  try {
    const db = await getDb();
    const now = new Date().toISOString();
    const recipient = await resolveCitizenRecipient(input);
    const idempotencyKey = `${input.grievanceId}:${input.eventType}:${input.currentStatus}:${
      input.idempotencyBucket ?? now.slice(0, 16)
    }`;

    const notificationId = `NTF-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;
    const { subject, bodyText, bodyHtml } = buildEmailContent(
      { ...input, citizenName: recipient.name, language: recipient.language },
      now
    );

    const status = recipient.email ? "PENDING" : "SKIPPED_NO_EMAIL";
    const failureReason = recipient.email ? null : "No registered citizen email address on complaint or account.";

    const res = await db
      .prepare(
        `INSERT INTO email_notification_queue (
          notification_id, idempotency_key, grievance_id, recipient_email, recipient_name,
          language, event_type, subject, body_text, body_html, status, attempts,
          max_attempts, next_retry_at, failure_reason, triggered_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 3, ?, ?, ?, ?)
        ON CONFLICT(idempotency_key) DO NOTHING`
      )
      .run(
        notificationId,
        idempotencyKey,
        input.grievanceId,
        recipient.email ?? "unregistered",
        recipient.name,
        recipient.language,
        input.eventType,
        subject,
        bodyText,
        bodyHtml,
        status,
        recipient.email ? now : null,
        failureReason,
        now,
        now
      );

    if (Number(res.changes ?? 0) === 0) {
      return { queued: false, duplicate: true };
    }

    if (recipient.email) {
      // Non-blocking background dispatch so complaint API response is never delayed
      setTimeout(() => {
        void processEmailNotificationQueue(5).catch(() => {});
      }, 0);
    }

    if (recipient.userId) {
      void sendCitizenBrowserPush({
        citizenUserId: recipient.userId,
        title: subject.replace(/\s*\|\s*Samadhan Setu$/i, ""),
        body: `${input.grievanceId}: ${input.summaryMessage}`.slice(0, 180),
        url: `/citizen?tab=track&id=${encodeURIComponent(input.grievanceId)}`,
        tag: notificationId,
      }).catch(() => {});
    }

    return { queued: true, notificationId };
  } catch {
    return { queued: false };
  }
}

export async function deliverSingleEmail(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<{ ok: true; messageId: string } | { ok: false; error: string }> {
  const res = await sendEmailSmart({
    to: params.to,
    subject: params.subject,
    text: params.text,
    html: params.html,
  });
  if (!res.ok) {
    return { ok: false, error: res.error || "Email delivery failed." };
  }
  return { ok: true, messageId: res.messageId || `mail-${Date.now()}` };
}

export async function processEmailNotificationQueue(batchSize = 10): Promise<{
  processed: number;
  sent: number;
  failed: number;
}> {
  const db = await getDb();
  const nowIso = new Date().toISOString();
  const due = (await db
    .prepare(
      `SELECT notification_id, recipient_email, subject, body_text, body_html, attempts, max_attempts
       FROM email_notification_queue
       WHERE status IN ('PENDING', 'RETRY_SCHEDULED')
         AND (next_retry_at IS NULL OR next_retry_at <= ?)
       ORDER BY triggered_at ASC
       LIMIT ?`
    )
    .all(nowIso, batchSize)) as Array<{
    notification_id: string;
    recipient_email: string;
    subject: string;
    body_text: string;
    body_html: string;
    attempts: number;
    max_attempts: number;
  }>;

  let sent = 0;
  let failed = 0;

  for (const row of due) {
    const nextAttempts = Number(row.attempts) + 1;
    const delivery = await deliverSingleEmail({
      to: row.recipient_email,
      subject: row.subject,
      text: row.body_text,
      html: row.body_html,
    });
    const ts = new Date().toISOString();
    if (delivery.ok) {
      sent += 1;
      await db
        .prepare(
          `UPDATE email_notification_queue
           SET status = 'SENT', attempts = ?, provider_message_id = ?, failure_reason = NULL,
               sent_at = ?, updated_at = ?
           WHERE notification_id = ?`
        )
        .run(nextAttempts, delivery.messageId, ts, ts, row.notification_id);
    } else {
      failed += 1;
      const exhausted = nextAttempts >= Number(row.max_attempts || 3);
      const backoffMs = nextAttempts === 1 ? 60_000 : nextAttempts === 2 ? 300_000 : 900_000;
      const nextRetryAt = exhausted ? null : new Date(Date.now() + backoffMs).toISOString();
      await db
        .prepare(
          `UPDATE email_notification_queue
           SET status = ?, attempts = ?, next_retry_at = ?, failure_reason = ?, updated_at = ?
           WHERE notification_id = ?`
        )
        .run(
          exhausted ? "FAILED" : "RETRY_SCHEDULED",
          nextAttempts,
          nextRetryAt,
          delivery.error,
          ts,
          row.notification_id
        );
    }
  }

  return { processed: due.length, sent, failed };
}

export async function listEmailNotificationHistory(
  session: SessionContext,
  filters?: { grievanceId?: string; status?: string; limit?: number }
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const where: string[] = [];
  const params: Array<string | number> = [];
  if (filters?.grievanceId?.trim()) {
    where.push("grievance_id = ?");
    params.push(filters.grievanceId.trim().toUpperCase());
  }
  if (filters?.status && filters.status !== "ALL") {
    where.push("status = ?");
    params.push(filters.status);
  }
  const sql = `
    SELECT notification_id, grievance_id, recipient_email, language, event_type,
           subject, status, attempts, max_attempts, next_retry_at,
           provider_message_id, failure_reason, triggered_at, sent_at
    FROM email_notification_queue
    ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY triggered_at DESC
    LIMIT ?
  `;
  params.push(Math.min(200, Math.max(10, filters?.limit ?? 50)));
  const items = await db.prepare(sql).all(...params);
  return { ok: true as const, items };
}

export async function retryEmailNotification(session: SessionContext, notificationId: string) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const now = new Date().toISOString();
  await db
    .prepare(
      `UPDATE email_notification_queue
       SET status = 'PENDING', next_retry_at = ?, updated_at = ?
       WHERE notification_id = ?`
    )
    .run(now, now, notificationId);
  const res = await processEmailNotificationQueue(5);
  return { ok: true as const, ...res };
}
