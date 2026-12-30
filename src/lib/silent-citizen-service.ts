import crypto from "node:crypto";
import { getDb, type DbClient } from "@/lib/db";
import { enqueueCitizenStatusNotification } from "@/lib/notification-service";
import type { SessionContext } from "@/lib/types";

export type CitizenResponseState =
  | "AWAITING_RESPONSE"
  | "REMINDER_SENT"
  | "FOLLOWUP_SENT"
  | "NOTIFICATION_FAILED"
  | "ATTENTION_REQUIRED"
  | "DECLINED_TO_RESPOND"
  | "RESPONDED";

export interface SilentCitizenConfig {
  reminderAfterHours: number;
  followupAfterHours: number;
  attentionAfterHours: number;
  maxReminders: number;
}

export function getSilentCitizenConfig(): SilentCitizenConfig {
  return {
    reminderAfterHours: Math.max(1, Number(process.env.SILENT_REMINDER_AFTER_HOURS || 24)),
    followupAfterHours: Math.max(2, Number(process.env.SILENT_FOLLOWUP_AFTER_HOURS || 48)),
    attentionAfterHours: Math.max(3, Number(process.env.SILENT_ATTENTION_AFTER_HOURS || 72)),
    maxReminders: Math.max(1, Number(process.env.SILENT_MAX_REMINDERS || 2)),
  };
}

export interface ProcessSilentRemindersResult {
  checkedCount: number;
  remindersSent: number;
  followupsSent: number;
  flaggedForAttention: number;
  deliveryFailuresDetected: number;
}

/**
 * Idempotent, concurrency-safe background processor for silent citizens.
 * - Never auto-resolves, closes, or marks a complaint as satisfied due to silence.
 * - Uses advisory lock 810202604 + notification idempotency buckets to prevent duplicate sends.
 */
export async function processSilentCitizenReminders(opts?: {
  nowIso?: string;
  limit?: number;
  dbOverride?: DbClient;
}): Promise<ProcessSilentRemindersResult> {
  const db = opts?.dbOverride ?? (await getDb());
  const nowIso = opts?.nowIso ?? new Date().toISOString();
  const nowMs = Date.parse(nowIso);
  const cfg = getSilentCitizenConfig();
  const safeLimit = Math.min(200, Math.max(1, opts?.limit ?? 100));

  const pendingNotifications: Array<{
    requestId: string;
    grievanceId: string;
    eventType: "INFO_REMINDER" | "INFO_FOLLOWUP";
    bucket: string;
    question: string;
    category: string;
    departmentId: string;
    language: string;
    citizenName: string | null;
    citizenEmail: string | null;
    citizenUserId: string | null;
    status: string;
  }> = [];

  const summary = await db.transaction(async (tx) => {
    await tx.get("SELECT pg_advisory_xact_lock(810202604) as locked");

    const openRequests = await tx
      .prepare(
        `SELECT ir.request_id, ir.grievance_id, ir.question, ir.created_at, ir.response_deadline_at,
                ir.reminder_count, ir.last_reminded_at, ir.followup_count, ir.last_followup_at,
                ir.citizen_response_state, ir.requires_officer_attention, ir.delivery_status,
                g.status AS grievance_status, g.category, g.department_id, g.language,
                g.citizen_name, g.citizen_contact, g.citizen_user_id
         FROM info_requests ir
         JOIN grievances g ON g.grievance_id = ir.grievance_id
         WHERE ir.status = 'OPEN'
           AND g.status NOT IN ('Resolved', 'Closed', 'Quarantined')
           AND g.is_quarantined = 0
         ORDER BY ir.created_at ASC
         LIMIT ?`
      )
      .all<Record<string, unknown>>(safeLimit);

    let remindersSent = 0;
    let followupsSent = 0;
    let flaggedForAttention = 0;
    let deliveryFailuresDetected = 0;

    for (const row of openRequests) {
      const requestId = String(row.request_id);
      const grievanceId = String(row.grievance_id);
      const createdMs = Date.parse(String(row.created_at || nowIso));
      const deadlineMs = row.response_deadline_at
        ? Date.parse(String(row.response_deadline_at))
        : createdMs + cfg.reminderAfterHours * 3600_000;
      const elapsedHours = Math.max(0, (nowMs - createdMs) / 3600_000);
      const reminderCount = Number(row.reminder_count ?? 0);
      const followupCount = Number(row.followup_count ?? 0);
      const currentState = String(row.citizen_response_state || "AWAITING_RESPONSE");

      if (currentState === "DECLINED_TO_RESPOND" || currentState === "RESPONDED") {
        continue;
      }

      // Check latest notification delivery status for this grievance's info requests
      const failedNotif = await tx
        .prepare(
          `SELECT status FROM email_notification_queue
           WHERE grievance_id = ? AND event_type IN ('INFO_REQUESTED', 'INFO_REMINDER', 'INFO_FOLLOWUP')
           ORDER BY triggered_at DESC LIMIT 1`
        )
        .get<{ status?: string }>(grievanceId);

      const deliveryFailed = failedNotif?.status === "FAILED";
      if (deliveryFailed && String(row.delivery_status) !== "FAILED") {
        deliveryFailuresDetected += 1;
        flaggedForAttention += 1;
        await tx.run(
          `UPDATE info_requests
           SET delivery_status = 'FAILED',
               citizen_response_state = 'NOTIFICATION_FAILED',
               requires_officer_attention = 1
           WHERE request_id = ?`,
          requestId
        );
        await tx.run(
          `INSERT INTO audit_events (
            event_id, grievance_id, actor_type, actor_role, actor_name,
            model_name, confidence, action, explanation, evidence_json,
            policy_rationale, created_at
          ) VALUES (?, ?, 'SYSTEM', 'SYSTEM', 'Silent Citizen Monitor', NULL, NULL, 'CITIZEN_NOTIFICATION_FAILED', ?, ?, ?, ?)`,
          `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          grievanceId,
          `Clarification notification delivery failed for request ${requestId}; flagged for officer attention without closing complaint.`,
          JSON.stringify([`Request ID: ${requestId}`]),
          "Silence or failed notification delivery never auto-resolves a grievance.",
          nowIso
        );
        continue;
      }

      const citizenEmail =
        row.citizen_contact && String(row.citizen_contact).includes("@")
          ? String(row.citizen_contact)
          : null;

      // Step 1: Send initial reminder once past response_deadline_at
      if (nowMs >= deadlineMs && reminderCount === 0 && reminderCount < cfg.maxReminders) {
        remindersSent += 1;
        await tx.run(
          `UPDATE info_requests
           SET reminder_count = reminder_count + 1,
               last_reminded_at = ?,
               citizen_response_state = 'REMINDER_SENT'
           WHERE request_id = ? AND reminder_count = 0`,
          nowIso,
          requestId
        );
        await tx.run(
          `INSERT INTO audit_events (
            event_id, grievance_id, actor_type, actor_role, actor_name,
            model_name, confidence, action, explanation, evidence_json,
            policy_rationale, created_at
          ) VALUES (?, ?, 'SYSTEM', 'SYSTEM', 'Silent Citizen Monitor', NULL, NULL, 'CITIZEN_SILENCE_REMINDER', ?, ?, ?, ?)`,
          `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          grievanceId,
          `Sent clarification reminder #1 for unanswered request ${requestId}.`,
          JSON.stringify([`Request ID: ${requestId}`]),
          "Citizen has not replied yet; case remains open.",
          nowIso
        );
        pendingNotifications.push({
          requestId,
          grievanceId,
          eventType: "INFO_REMINDER",
          bucket: `${requestId}:reminder:1`,
          question: String(row.question),
          category: String(row.category),
          departmentId: String(row.department_id),
          language: String(row.language || "en"),
          citizenName: row.citizen_name ? String(row.citizen_name) : null,
          citizenEmail,
          citizenUserId: row.citizen_user_id ? String(row.citizen_user_id) : null,
          status: String(row.grievance_status),
        });
        continue;
      }

      // Step 2: Send follow-up after followupAfterHours
      if (elapsedHours >= cfg.followupAfterHours && followupCount === 0) {
        followupsSent += 1;
        await tx.run(
          `UPDATE info_requests
           SET followup_count = followup_count + 1,
               last_followup_at = ?,
               citizen_response_state = 'FOLLOWUP_SENT'
           WHERE request_id = ? AND followup_count = 0`,
          nowIso,
          requestId
        );
        await tx.run(
          `INSERT INTO audit_events (
            event_id, grievance_id, actor_type, actor_role, actor_name,
            model_name, confidence, action, explanation, evidence_json,
            policy_rationale, created_at
          ) VALUES (?, ?, 'SYSTEM', 'SYSTEM', 'Silent Citizen Monitor', NULL, NULL, 'CITIZEN_SILENCE_FOLLOWUP', ?, ?, ?, ?)`,
          `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          grievanceId,
          `Sent follow-up notice for unanswered request ${requestId}.`,
          JSON.stringify([`Request ID: ${requestId}`]),
          "Citizen may have poor connectivity; preserving open state.",
          nowIso
        );
        pendingNotifications.push({
          requestId,
          grievanceId,
          eventType: "INFO_FOLLOWUP",
          bucket: `${requestId}:followup:1`,
          question: String(row.question),
          category: String(row.category),
          departmentId: String(row.department_id),
          language: String(row.language || "en"),
          citizenName: row.citizen_name ? String(row.citizen_name) : null,
          citizenEmail,
          citizenUserId: row.citizen_user_id ? String(row.citizen_user_id) : null,
          status: String(row.grievance_status),
        });
        continue;
      }

      // Step 3: Flag for officer human attention if still unanswered past attentionAfterHours
      if (
        elapsedHours >= cfg.attentionAfterHours &&
        Number(row.requires_officer_attention ?? 0) === 0
      ) {
        flaggedForAttention += 1;
        await tx.run(
          `UPDATE info_requests
           SET requires_officer_attention = 1,
               citizen_response_state = 'ATTENTION_REQUIRED'
           WHERE request_id = ? AND requires_officer_attention = 0`,
          requestId
        );
        await tx.run(
          `INSERT INTO audit_events (
            event_id, grievance_id, actor_type, actor_role, actor_name,
            model_name, confidence, action, explanation, evidence_json,
            policy_rationale, created_at
          ) VALUES (?, ?, 'SYSTEM', 'SYSTEM', 'Silent Citizen Monitor', NULL, NULL, 'SILENT_CITIZEN_OFFICER_ATTENTION', ?, ?, ?, ?)`,
          `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          grievanceId,
          `Citizen remains unreachable after ${cfg.attentionAfterHours}h for request ${requestId}. Flagged for officer review; complaint remains open.`,
          JSON.stringify([`Request ID: ${requestId}`]),
          "Silence never counts as resolution, satisfaction, or consent.",
          nowIso
        );
      }
    }

    return {
      checkedCount: openRequests.length,
      remindersSent,
      followupsSent,
      flaggedForAttention,
      deliveryFailuresDetected,
    };
  });

  // Enqueue notifications outside transaction using existing idempotent queue
  for (const n of pendingNotifications) {
    await enqueueCitizenStatusNotification({
      grievanceId: n.grievanceId,
      eventType: n.eventType,
      currentStatus: n.status,
      category: n.category,
      departmentName: n.departmentId,
      summaryMessage: `Reminder for your clarification request: "${n.question}". Please reply when you are back online.`,
      language: n.language,
      citizenName: n.citizenName,
      citizenEmail: n.citizenEmail,
      citizenUserId: n.citizenUserId,
      idempotencyBucket: n.bucket,
    }).catch(() => {});
  }

  return summary;
}

export async function getSilentCitizenSummary(grievanceId: string) {
  const db = await getDb();
  const rows = await db
    .prepare(
      `SELECT request_id, question, status, created_at, responded_at, response_deadline_at,
              reminder_count, last_reminded_at, followup_count, last_followup_at,
              citizen_response_state, requires_officer_attention, delivery_status
       FROM info_requests
       WHERE grievance_id = ?
       ORDER BY created_at DESC`
    )
    .all<Record<string, unknown>>(grievanceId);

  return rows.map((r) => ({
    requestId: String(r.request_id),
    question: String(r.question),
    status: String(r.status),
    createdAt: String(r.created_at),
    respondedAt: r.responded_at ? String(r.responded_at) : null,
    responseDeadlineAt: r.response_deadline_at ? String(r.response_deadline_at) : null,
    reminderCount: Number(r.reminder_count ?? 0),
    lastRemindedAt: r.last_reminded_at ? String(r.last_reminded_at) : null,
    followupCount: Number(r.followup_count ?? 0),
    lastFollowupAt: r.last_followup_at ? String(r.last_followup_at) : null,
    citizenResponseState: String(r.citizen_response_state ?? "AWAITING_RESPONSE") as CitizenResponseState,
    requiresOfficerAttention: Boolean(r.requires_officer_attention),
    deliveryStatus: String(r.delivery_status ?? "SENT"),
  }));
}

export async function markCitizenDeclinedResponse(
  grievanceId: string,
  requestId: string,
  session: SessionContext
) {
  const db = await getDb();
  const nowIso = new Date().toISOString();
  await db
    .prepare(
      `UPDATE info_requests
       SET citizen_response_state = 'DECLINED_TO_RESPOND',
           requires_officer_attention = 1,
           responded_at = ?
       WHERE request_id = ? AND grievance_id = ?`
    )
    .run(nowIso, requestId, grievanceId);

  await db
    .prepare(
      `INSERT INTO audit_events (
        event_id, grievance_id, actor_type, actor_role, actor_name,
        model_name, confidence, action, explanation, evidence_json,
        policy_rationale, created_at
      ) VALUES (?, ?, 'CITIZEN', ?, ?, NULL, NULL, 'CITIZEN_DECLINED_INFO', ?, ?, ?, ?)`
    )
    .run(
      `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      grievanceId,
      session.role,
      session.actorName,
      `Citizen explicitly declined to provide additional info for request ${requestId}; flagged for officer review.`,
      JSON.stringify([`Request ID: ${requestId}`]),
      "Complaint remains open for officer handling.",
      nowIso
    );
}
