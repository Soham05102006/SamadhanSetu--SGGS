import crypto from "node:crypto";
import nodemailer from "nodemailer";
import { getDb } from "./db";
import { recordSystemAuditEvent } from "./grievance-service";
import { invalidateAllOperationalCaches } from "./server-cache";
import type {
  CommunicationDispatchRecord,
  RolePermissionRecord,
  SessionContext,
  SystemSettingRecord,
  UserRole,
} from "./types";

export function getChannelIntegrationStatus() {
  const emailConfigured = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
  const whatsappConfigured = Boolean(process.env.WHATSAPP_API_TOKEN && process.env.WHATSAPP_PHONE_ID);
  return {
    portalInbox: {
      configured: true,
      label: "In-App Portal Inbox (PostgreSQL)",
      detail: "Operational for citizens, officers, and announcements.",
    },
    email: {
      configured: emailConfigured,
      label: "Email (SMTP Gateway)",
      detail: emailConfigured
        ? "SMTP credentials detected in server environment."
        : "Not configured (requires SMTP_HOST, SMTP_USER, SMTP_PASS). Delivery will not be simulated.",
    },
    whatsapp: {
      configured: whatsappConfigured,
      label: "WhatsApp Business API",
      detail: whatsappConfigured
        ? "WhatsApp Business API credentials detected."
        : "Not configured (requires WHATSAPP_API_TOKEN, WHATSAPP_PHONE_ID). Delivery will not be simulated.",
    },
  };
}

export async function getCommunicationCenterData(session: SessionContext) {
  if (session.role === "CITIZEN" || !session.userId) {
    return { ok: false as const, error: "Forbidden: staff or Admin role required.", httpStatus: 403 as const };
  }

  const db = await getDb();
  const isAdmin = session.role === "ADMIN";
  const dispatches = isAdmin
    ? await db.prepare("SELECT * FROM communication_dispatches ORDER BY created_at DESC LIMIT 100").all<Record<string, unknown>>()
    : await db
        .prepare(
          `SELECT * FROM communication_dispatches
           WHERE recipient_user_id = ? OR sender_user_id = ? OR audience_type = 'ANNOUNCEMENT'
           ORDER BY created_at DESC LIMIT 100`
        )
        .all<Record<string, unknown>>(session.userId, session.userId);

  const mappedDispatches: CommunicationDispatchRecord[] = dispatches.map((r) => ({
    dispatch_id: String(r.dispatch_id),
    audience_type: String(r.audience_type) as CommunicationDispatchRecord["audience_type"],
    recipient_user_id: r.recipient_user_id ? String(r.recipient_user_id) : null,
    recipient_label: String(r.recipient_label),
    channel: String(r.channel) as CommunicationDispatchRecord["channel"],
    subject: String(r.subject),
    body: String(r.body),
    related_grievance_id: r.related_grievance_id ? String(r.related_grievance_id) : null,
    delivery_status: String(r.delivery_status) as CommunicationDispatchRecord["delivery_status"],
    status_detail: String(r.status_detail),
    sender_user_id: String(r.sender_user_id),
    sender_name: String(r.sender_name),
    created_at: String(r.created_at),
  }));

  const announcements = await db
    .prepare("SELECT * FROM official_communications WHERE comm_type = 'ANNOUNCEMENT' ORDER BY created_at DESC LIMIT 40")
    .all<Record<string, unknown>>();

  const users = isAdmin
    ? await db
        .prepare(
          `SELECT u.user_id, u.full_name, u.role, u.email_demo, u.account_status, u.is_active,
                  COALESCE(np.portal_inbox_enabled, 1) as portal_inbox_enabled,
                  COALESCE(np.email_enabled, 1) as email_enabled,
                  COALESCE(np.whatsapp_enabled, 0) as whatsapp_enabled,
                  COALESCE(np.sla_alerts_enabled, 1) as sla_alerts_enabled,
                  COALESCE(np.announcements_enabled, 1) as announcements_enabled
           FROM users u
           LEFT JOIN notification_preferences np ON u.user_id = np.user_id
           WHERE u.is_active = 1
           ORDER BY u.role ASC, u.full_name ASC`
        )
        .all<Record<string, unknown>>()
    : await db
        .prepare(
          `SELECT u.user_id, u.full_name, u.role, u.email_demo, u.account_status, u.is_active,
                  COALESCE(np.portal_inbox_enabled, 1) as portal_inbox_enabled,
                  COALESCE(np.email_enabled, 1) as email_enabled,
                  COALESCE(np.whatsapp_enabled, 0) as whatsapp_enabled,
                  COALESCE(np.sla_alerts_enabled, 1) as sla_alerts_enabled,
                  COALESCE(np.announcements_enabled, 1) as announcements_enabled
           FROM users u
           LEFT JOIN notification_preferences np ON u.user_id = np.user_id
           WHERE u.is_active = 1 AND u.role != 'CITIZEN'
           ORDER BY u.role ASC, u.full_name ASC`
        )
        .all<Record<string, unknown>>();

  const policyRows = await db
    .prepare("SELECT setting_key, setting_value FROM system_settings WHERE category = 'NOTIFICATIONS'")
    .all<{ setting_key: string; setting_value: string }>();

  return {
    ok: true as const,
    scope: isAdmin ? ("ADMIN" as const) : ("STAFF" as const),
    integrationStatus: getChannelIntegrationStatus(),
    dispatches: mappedDispatches,
    announcements,
    recipients: users.map((u) => ({
      user_id: String(u.user_id),
      full_name: String(u.full_name),
      role: String(u.role),
      account_status: String(u.account_status ?? "Active"),
      preferences: {
        portal_inbox_enabled: Boolean(u.portal_inbox_enabled),
        email_enabled: Boolean(u.email_enabled),
        whatsapp_enabled: Boolean(u.whatsapp_enabled),
        sla_alerts_enabled: Boolean(u.sla_alerts_enabled),
        announcements_enabled: Boolean(u.announcements_enabled),
      },
    })),
    policies: Object.fromEntries(policyRows.map((p) => [p.setting_key, p.setting_value])),
  };
}

export async function dispatchCommunication(
  session: SessionContext,
  input: {
    audienceType: "CITIZEN" | "CATEGORY_OFFICER" | "DEPT_OFFICER" | "ALL_STAFF" | "ANNOUNCEMENT";
    recipientUserId?: string;
    channel: "PORTAL_INBOX" | "EMAIL" | "WHATSAPP";
    subject: string;
    body: string;
    relatedGrievanceId?: string;
  }
) {
  if (session.role !== "ADMIN") {
    return {
      ok: false as const,
      error: "Forbidden: explicit Super Admin role required for centralized notifications & broadcasts.",
      httpStatus: 403 as const,
    };
  }
  const subject = input.subject.trim();
  const body = input.body.trim();
  if (!subject || !body) {
    return { ok: false as const, error: "Subject and message body are required.", httpStatus: 400 as const };
  }

  const db = await getDb();
  const now = new Date().toISOString();
  const integrations = getChannelIntegrationStatus();

  const policyRowsRaw = await db
    .prepare("SELECT setting_key, setting_value FROM system_settings WHERE category = 'NOTIFICATIONS'")
    .all<{ setting_key: string; setting_value: string }>();
  const policyMap = new Map(policyRowsRaw.map((r) => [r.setting_key, r.setting_value]));

  // Resolve target user(s)
  let targets: Array<{
    user_id: string;
    full_name: string;
    role: string;
    email_demo: string;
    portal_inbox_enabled: number;
    email_enabled: number;
    whatsapp_enabled: number;
    announcements_enabled: number;
  }> = [];

  if (input.recipientUserId?.trim()) {
    const row = await db
      .prepare(
        `SELECT u.user_id, u.full_name, u.role, u.email_demo,
                COALESCE(np.portal_inbox_enabled, 1) as portal_inbox_enabled,
                COALESCE(np.email_enabled, 1) as email_enabled,
                COALESCE(np.whatsapp_enabled, 0) as whatsapp_enabled,
                COALESCE(np.announcements_enabled, 1) as announcements_enabled
         FROM users u
         LEFT JOIN notification_preferences np ON u.user_id = np.user_id
         WHERE u.user_id = ? AND u.is_active = 1`
      )
      .get<typeof targets[number]>(input.recipientUserId.trim());
    if (!row) {
      return { ok: false as const, error: "Active recipient account not found.", httpStatus: 404 as const };
    }
    targets = [row];
  } else {
    const roleFilter =
      input.audienceType === "CITIZEN"
        ? "u.role = 'CITIZEN'"
        : input.audienceType === "CATEGORY_OFFICER"
          ? "u.role = 'CATEGORY_OFFICER'"
          : input.audienceType === "DEPT_OFFICER"
            ? "u.role = 'DEPT_OFFICER'"
            : "u.role IN ('DEPT_OFFICER', 'CATEGORY_OFFICER')";
    targets = await db
      .prepare(
        `SELECT u.user_id, u.full_name, u.role, u.email_demo,
                COALESCE(np.portal_inbox_enabled, 1) as portal_inbox_enabled,
                COALESCE(np.email_enabled, 1) as email_enabled,
                COALESCE(np.whatsapp_enabled, 0) as whatsapp_enabled,
                COALESCE(np.announcements_enabled, 1) as announcements_enabled
         FROM users u
         LEFT JOIN notification_preferences np ON u.user_id = np.user_id
         WHERE u.is_active = 1 AND ${roleFilter}`
      )
      .all<typeof targets[number]>();
  }

  // Publish announcement into official_communications if audience is ANNOUNCEMENT
  if (input.audienceType === "ANNOUNCEMENT") {
    const commId = `COM-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    await db
      .prepare(
        `INSERT INTO official_communications (
          comm_id, comm_type, subject, body, sender_user_id, sender_role, sender_name,
          recipient_user_id, recipient_role, department_id, is_read, is_archived, created_at
        ) VALUES (?, 'ANNOUNCEMENT', ?, ?, ?, ?, ?, NULL, 'ALL_STAFF', NULL, 0, 0, ?)`
      )
      .run(commId, subject, body, session.userId ?? "USR-ADMIN-01", session.role, session.actorName, now);
  }

  const results: Array<{ dispatchId: string; recipient: string; status: string; detail: string }> = [];
  const insDispatch = db.prepare(
    `INSERT INTO communication_dispatches (
      dispatch_id, audience_type, recipient_user_id, recipient_label, channel,
      subject, body, related_grievance_id, delivery_status, status_detail,
      sender_user_id, sender_name, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  for (const t of targets) {
    const dispatchId = `DSP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    let status: CommunicationDispatchRecord["delivery_status"] = "DELIVERED_IN_PORTAL";
    let detail = "Recorded in recipient in-app portal inbox.";

    if (input.audienceType === "ANNOUNCEMENT" && !t.announcements_enabled) {
      status = "BLOCKED_OPT_OUT";
      detail = "Recipient opted out of announcement notifications.";
    } else if (input.channel === "PORTAL_INBOX") {
      if (policyMap.get("portal_inbox_notifications") === "false") {
        status = "BLOCKED_POLICY";
        detail = "Portal inbox notifications are disabled in System Notification Policies.";
      } else if (!t.portal_inbox_enabled) {
        status = "BLOCKED_OPT_OUT";
        detail = "Recipient disabled portal inbox notifications.";
      } else {
        status = input.audienceType === "ANNOUNCEMENT" ? "PUBLISHED" : "DELIVERED_IN_PORTAL";
        if (t.role !== "CITIZEN" && input.audienceType !== "ANNOUNCEMENT") {
          await db
            .prepare(
              `INSERT INTO official_communications (
                comm_id, comm_type, subject, body, sender_user_id, sender_role, sender_name,
                recipient_user_id, recipient_role, department_id, is_read, is_archived, created_at
              ) VALUES (?, 'DIRECT', ?, ?, ?, ?, ?, ?, ?, NULL, 0, 0, ?)`
            )
            .run(
              `COM-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
              subject,
              body,
              session.userId ?? "USR-ADMIN-01",
              session.role,
              session.actorName,
              t.user_id,
              t.role,
              now
            );
        } else if (t.role === "CITIZEN" && input.relatedGrievanceId?.trim()) {
          await db
            .prepare(
              `INSERT INTO mock_notifications (
                notification_id, grievance_id, channel, recipient_demo, message, idempotency_key, created_at
              ) VALUES (?, ?, 'CITIZEN_INBOX_DEMO', ?, ?, ?, ?)
              ON CONFLICT DO NOTHING`
            )
            .run(
              `NTF-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
              input.relatedGrievanceId.trim(),
              t.user_id,
              `${subject}: ${body}`,
              `admin-comm:${dispatchId}`,
              now
            );
        }
      }
    } else if (input.channel === "EMAIL") {
      if (policyMap.get("email_gateway_enabled") !== "true") {
        status = "BLOCKED_POLICY";
        detail = "Email gateway is disabled by system communication policy.";
      } else if (!t.email_enabled) {
        status = "BLOCKED_OPT_OUT";
        detail = "Recipient opted out of email notifications.";
      } else if (!integrations.email.configured) {
        status = "FAILED_NOT_CONFIGURED";
        detail = "Delivery NOT sent: SMTP provider (SMTP_HOST/SMTP_USER/SMTP_PASS) is not configured.";
      } else if (!t.email_demo || !t.email_demo.includes("@") || t.email_demo.endsWith(".invalid")) {
        status = "BLOCKED_POLICY";
        detail = `Skipped external SMTP for synthetic/invalid address (${t.email_demo || "none"}).`;
      } else {
        try {
          const port = Number(process.env.SMTP_PORT || 587);
          const transporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port,
            secure: port === 465,
            auth: {
              user: process.env.SMTP_USER,
              pass: process.env.SMTP_PASS,
            },
          });
          const msgId = `<samadhansetu-${dispatchId}@samadhansetu.local>`;
          const info = await transporter.sendMail({
            from: `"Samadhan Setu" <${process.env.SMTP_USER}>`,
            to: t.email_demo,
            subject: subject.includes(`[${dispatchId}]`) ? subject : `${subject} [${dispatchId}]`,
            text: body,
            headers: {
              "Message-ID": msgId,
            },
          });
          const actualMsgId = info.messageId || msgId;
          status = "PUBLISHED";
          detail = `Delivered via SMTP (${process.env.SMTP_HOST}) · Message ID: ${actualMsgId}`;
          await db
            .prepare(
              `INSERT INTO email_messages (
                email_id, thread_id, comm_id, dispatch_id, message_id_header,
                in_reply_to, references_header, direction,
                sender_email, sender_name, recipient_email, recipient_name,
                subject, body_text, attachments_json, is_read, matched_status, sync_status,
                received_at, created_at
              ) VALUES (?, ?, NULL, ?, ?, NULL, NULL, 'OUTBOUND', ?, ?, ?, ?, ?, ?, '[]', 1, 'MATCHED', 'SYNCED', ?, ?)
              ON CONFLICT DO NOTHING`
            )
            .run(
              `EML-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
              dispatchId,
              dispatchId,
              actualMsgId,
              String(process.env.SMTP_USER || "admin@samadhansetu.local"),
              session.actorName,
              t.email_demo,
              t.full_name,
              subject,
              body,
              now,
              now
            );
        } catch (err) {
          status = "FAILED_NOT_CONFIGURED";
          detail = `SMTP delivery failed: ${err instanceof Error ? err.message : String(err)}`;
        }
      }
    } else if (input.channel === "WHATSAPP") {
      if (policyMap.get("whatsapp_gateway_enabled") !== "true") {
        status = "BLOCKED_POLICY";
        detail = "WhatsApp gateway is disabled by system communication policy.";
      } else if (!t.whatsapp_enabled) {
        status = "BLOCKED_OPT_OUT";
        detail = "Recipient opted out of WhatsApp notifications.";
      } else if (!integrations.whatsapp.configured) {
        status = "FAILED_NOT_CONFIGURED";
        detail = "Delivery NOT sent: WhatsApp Business API (WHATSAPP_API_TOKEN/WHATSAPP_PHONE_ID) is not configured.";
      }
    }

    await insDispatch.run(
      dispatchId,
      input.audienceType,
      t.user_id,
      `${t.full_name} (${t.role})`,
      input.channel,
      subject,
      body,
      input.relatedGrievanceId?.trim() || null,
      status,
      detail,
      session.userId ?? "USR-ADMIN-01",
      session.actorName,
      now
    );

    results.push({ dispatchId, recipient: t.full_name, status, detail });
  }

  await recordSystemAuditEvent({
    module: "COMMUNICATION_CENTER",
    targetId: input.recipientUserId ?? input.audienceType,
    session,
    action: "DISPATCH_COMMUNICATION",
    reason: `Dispatched ${input.channel} to ${results.length} recipient(s): ${subject}`,
    details: { channel: input.channel, audienceType: input.audienceType, count: results.length },
  });

  const anyFailedUnconfigured = results.some((r) => r.status === "FAILED_NOT_CONFIGURED");
  return {
    ok: true as const,
    results,
    warning: anyFailedUnconfigured
      ? "External provider is not configured. Recorded as FAILED_NOT_CONFIGURED (delivery was not simulated)."
      : null,
  };
}

export async function updateUserNotificationPreferences(
  session: SessionContext,
  input: {
    userId: string;
    portal_inbox_enabled?: boolean;
    email_enabled?: boolean;
    whatsapp_enabled?: boolean;
    sla_alerts_enabled?: boolean;
    announcements_enabled?: boolean;
  }
) {
  if (session.role !== "ADMIN" && session.userId !== input.userId) {
    return { ok: false as const, error: "Forbidden.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const exists = await db.prepare("SELECT user_id FROM users WHERE user_id = ?").get(input.userId);
  if (!exists) {
    return { ok: false as const, error: "User not found.", httpStatus: 404 as const };
  }

  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO notification_preferences (
        user_id, portal_inbox_enabled, email_enabled, whatsapp_enabled, sla_alerts_enabled, announcements_enabled, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        portal_inbox_enabled = EXCLUDED.portal_inbox_enabled,
        email_enabled = EXCLUDED.email_enabled,
        whatsapp_enabled = EXCLUDED.whatsapp_enabled,
        sla_alerts_enabled = EXCLUDED.sla_alerts_enabled,
        announcements_enabled = EXCLUDED.announcements_enabled,
        updated_at = EXCLUDED.updated_at`
    )
    .run(
      input.userId,
      input.portal_inbox_enabled ?? true ? 1 : 0,
      input.email_enabled ?? true ? 1 : 0,
      input.whatsapp_enabled ?? false ? 1 : 0,
      input.sla_alerts_enabled ?? true ? 1 : 0,
      input.announcements_enabled ?? true ? 1 : 0,
      now
    );

  await recordSystemAuditEvent({
    module: "NOTIFICATION_PREFERENCES",
    targetId: input.userId,
    session,
    action: "UPDATE_NOTIFICATION_PREFERENCES",
    reason: `Updated notification preferences for ${input.userId}`,
  });

  return { ok: true as const };
}

export async function getAdminSettingsAndPermissions(session: SessionContext) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const settings = (
    await db
      .prepare("SELECT * FROM system_settings ORDER BY category ASC, setting_key ASC")
      .all<Record<string, unknown>>()
  ).map(
    (s): SystemSettingRecord => ({
      setting_key: String(s.setting_key),
      setting_value: String(s.setting_value),
      category: String(s.category) as SystemSettingRecord["category"],
      description: String(s.description),
      updated_by: s.updated_by ? String(s.updated_by) : null,
      updated_at: String(s.updated_at),
    })
  );

  const permissions = (
    await db
      .prepare("SELECT * FROM role_permissions ORDER BY role ASC, permission_key ASC")
      .all<Record<string, unknown>>()
  ).map(
    (p): RolePermissionRecord => ({
      role: String(p.role) as UserRole,
      permission_key: String(p.permission_key),
      allowed: Boolean(p.allowed),
      locked: Boolean(p.locked),
      description: String(p.description),
      updated_at: String(p.updated_at),
    })
  );

  return { ok: true as const, settings, permissions };
}

export async function updateAdminSettingsOrPermissions(
  session: SessionContext,
  input: {
    settings?: Array<{ setting_key: string; setting_value: string }>;
    permissions?: Array<{ role: UserRole; permission_key: string; allowed: boolean }>;
  }
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const now = new Date().toISOString();

  if (input.settings?.length) {
    for (const s of input.settings) {
      if (s.setting_key === "sensitive_requires_human_review" && s.setting_value !== "true") {
        return {
          ok: false as const,
          error: "Safety invariant locked: sensitive_requires_human_review cannot be disabled.",
          httpStatus: 400 as const,
        };
      }
      if (s.setting_key === "audit_retention_policy" && s.setting_value !== "APPEND_ONLY_IMMUTABLE") {
        return {
          ok: false as const,
          error: "Security policy locked: audit logs are permanently append-only.",
          httpStatus: 400 as const,
        };
      }
      await db
        .prepare(
          "UPDATE system_settings SET setting_value = ?, updated_by = ?, updated_at = ? WHERE setting_key = ?"
        )
        .run(String(s.setting_value).trim(), session.actorName, now, s.setting_key);
    }
    await recordSystemAuditEvent({
      module: "SYSTEM_SETTINGS",
      targetId: "SETTINGS_UPDATE",
      session,
      action: "UPDATE_SYSTEM_SETTINGS",
      reason: `Updated ${input.settings.length} system setting(s): ${input.settings.map((x) => x.setting_key).join(", ")}`,
      details: { settings: input.settings },
    });
  }

  if (input.permissions?.length) {
    for (const p of input.permissions) {
      const existing = await db
        .prepare("SELECT locked FROM role_permissions WHERE role = ? AND permission_key = ?")
        .get<{ locked: number }>(p.role, p.permission_key);
      if (!existing) {
        return { ok: false as const, error: `Unknown permission ${p.role}.${p.permission_key}.`, httpStatus: 404 as const };
      }
      if (existing.locked) {
        return {
          ok: false as const,
          error: `Permission '${p.permission_key}' for ${p.role} is locked by governance safety policy.`,
          httpStatus: 400 as const,
        };
      }
      await db
        .prepare("UPDATE role_permissions SET allowed = ?, updated_at = ? WHERE role = ? AND permission_key = ?")
        .run(p.allowed ? 1 : 0, now, p.role, p.permission_key);
    }
    await recordSystemAuditEvent({
      module: "ROLE_PERMISSIONS",
      targetId: "PERMISSIONS_MATRIX",
      session,
      action: "UPDATE_ROLE_PERMISSIONS",
      reason: `Updated ${input.permissions.length} role permission rule(s)`,
      details: { permissions: input.permissions },
    });
  }

  invalidateAllOperationalCaches();
  return getAdminSettingsAndPermissions(session);
}
