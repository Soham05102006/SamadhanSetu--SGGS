import crypto from "node:crypto";
import { getDb, type DbClient } from "@/lib/db";
import type {
  GoogleCalendarConnectionStatus,
  GoogleCalendarSyncStatus,
  PriorityLevel,
  StaffTaskStatus,
} from "@/lib/types";
import { decryptRefreshToken, encryptRefreshToken } from "./token-crypto";

const DEFAULT_SCOPES =
  "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/userinfo.email";
const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_ENDPOINT = "https://www.googleapis.com/oauth2/v2/userinfo";
const GOOGLE_REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke";
const GOOGLE_CALENDAR_API_BASE = "https://www.googleapis.com/calendar/v3";

const PRIORITY_COLOR_MAP: Record<PriorityLevel, string> = {
  LOW: "2",      // Sage / Green
  MEDIUM: "5",   // Banana / Yellow
  HIGH: "6",     // Tangerine / Orange
  CRITICAL: "11" // Tomato / Red
};

export interface GoogleOAuthConfig {
  configured: boolean;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  scopes: string[];
}

export interface GoogleConnectionPublicStatus {
  oauthConfigured: boolean;
  connected: boolean;
  connectionStatus: GoogleCalendarConnectionStatus | "NOT_CONNECTED";
  googleAccountEmail: string | null;
  calendarId: string;
  connectedAt: string | null;
  lastSyncedAt: string | null;
  revokedAt: string | null;
  lastError: string | null;
}

export interface GoogleSyncResult {
  ok: boolean;
  syncStatus: GoogleCalendarSyncStatus;
  googleEventId?: string | null;
  googleEventLink?: string | null;
  warning?: string;
  error?: string;
}

export function getAppBaseUrl(requestOrigin?: string): string {
  const configured =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.APP_BASE_URL?.trim() ||
    requestOrigin?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  return "http://localhost:3000";
}

export function getGoogleOAuthConfig(requestOrigin?: string): GoogleOAuthConfig {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || "";
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI?.trim() ||
    `${getAppBaseUrl(requestOrigin)}/api/google-calendar/callback`;
  const rawScopes = process.env.GOOGLE_CALENDAR_SCOPES?.trim() || DEFAULT_SCOPES;
  const scopes = rawScopes
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    configured: Boolean(clientId && clientSecret),
    clientId,
    clientSecret,
    redirectUri,
    scopes: scopes.length > 0 ? scopes : DEFAULT_SCOPES.split(" "),
  };
}

export function buildGoogleAuthUrl(state: string, requestOrigin?: string): string {
  const cfg = getGoogleOAuthConfig(requestOrigin);
  if (!cfg.configured) {
    throw new Error(
      "Google Calendar OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET."
    );
  }
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: "code",
    scope: cfg.scopes.join(" "),
    access_type: "offline",
    include_granted_scopes: "true",
    prompt: "consent",
    state,
  });
  return `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`;
}

export function sanitizeCalendarText(input: string | null | undefined, maxLen = 1500): string {
  if (!input) return "";
  return input
    .replace(/<[^>]*>/g, " ")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function addOneDayIsoDate(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function normalizeIstDateTime(dateStr: string, timeStr?: string | null, fallbackTime = "09:00"): string {
  if (dateStr.includes("T")) {
    if (/[+-]\d{2}:\d{2}|Z$/i.test(dateStr)) return dateStr;
    return `${dateStr}+05:30`;
  }
  const cleanTime = timeStr && /^\d{2}:\d{2}(:\d{2})?$/.test(timeStr.trim())
    ? (timeStr.trim().length === 5 ? `${timeStr.trim()}:00` : timeStr.trim())
    : `${fallbackTime}:00`;
  return `${dateStr}T${cleanTime}+05:30`;
}

export async function recordGoogleCalendarAudit(
  db: DbClient,
  entry: {
    taskId?: string | null;
    grievanceId?: string | null;
    userId?: string | null;
    actorUserId?: string | null;
    eventType: string;
    status: "SUCCESS" | "FAILED" | "SKIPPED";
    details: string;
  }
): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO google_calendar_audit_logs (
          log_id, task_id, grievance_id, user_id, actor_user_id, event_type, status, details, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `GCAL-${crypto.randomUUID().slice(0, 10).toUpperCase()}`,
        entry.taskId ?? null,
        entry.grievanceId ?? null,
        entry.userId ?? null,
        entry.actorUserId ?? null,
        entry.eventType,
        entry.status,
        entry.details.slice(0, 1000),
        new Date().toISOString()
      );
  } catch {
    // Audit logging must not crash core portal workflows
  }
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  maxAttempts = 3
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const res = await fetch(url, init);
      if (res.status === 429 || (res.status >= 500 && res.status <= 504)) {
        if (attempt < maxAttempts) {
          const delayMs = 250 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 100);
          await new Promise((r) => setTimeout(r, delayMs));
          continue;
        }
      }
      return res;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        const delayMs = 250 * Math.pow(2, attempt - 1);
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Google API network request failed.");
}

export async function exchangeGoogleCodeForTokens(
  code: string,
  requestOrigin?: string
): Promise<{
  refreshToken: string;
  accessToken: string;
  email: string;
  scopes: string;
}> {
  const cfg = getGoogleOAuthConfig(requestOrigin);
  if (!cfg.configured) {
    throw new Error("Google Calendar OAuth credentials are not configured.");
  }

  const tokenRes = await fetchWithRetry(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.redirectUri,
      grant_type: "authorization_code",
    }).toString(),
  });

  const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    scope?: string;
    error?: string;
    error_description?: string;
  };

  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(
      tokenJson.error_description || tokenJson.error || "Failed to exchange Google OAuth code."
    );
  }
  if (!tokenJson.refresh_token) {
    throw new Error(
      "Google did not return a refresh token. Please revoke app access in Google Account and reconnect with offline consent."
    );
  }

  const userRes = await fetchWithRetry(GOOGLE_USERINFO_ENDPOINT, {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  const userJson = (await userRes.json().catch(() => ({}))) as { email?: string };
  const email = userJson.email?.trim() || "";
  if (!email) {
    throw new Error("Unable to read Google account email address during OAuth connection.");
  }

  return {
    refreshToken: tokenJson.refresh_token,
    accessToken: tokenJson.access_token,
    email,
    scopes: tokenJson.scope || cfg.scopes.join(" "),
  };
}

export async function saveGoogleCalendarConnection(
  userId: string,
  input: {
    email: string;
    refreshToken: string;
    scopes: string;
    calendarId?: string;
  },
  dbClient?: DbClient
): Promise<void> {
  const db = dbClient ?? (await getDb());
  const now = new Date().toISOString();
  const encrypted = encryptRefreshToken(input.refreshToken);
  const connectionId = `GCON-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;

  await db
    .prepare(
      `INSERT INTO google_calendar_connections (
        connection_id, user_id, google_account_email, encrypted_refresh_token,
        calendar_id, connection_status, scopes, connected_at, last_synced_at,
        revoked_at, last_error, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'CONNECTED', ?, ?, NULL, NULL, NULL, ?)
      ON CONFLICT (user_id) DO UPDATE SET
        google_account_email = EXCLUDED.google_account_email,
        encrypted_refresh_token = EXCLUDED.encrypted_refresh_token,
        calendar_id = EXCLUDED.calendar_id,
        connection_status = 'CONNECTED',
        scopes = EXCLUDED.scopes,
        connected_at = EXCLUDED.connected_at,
        revoked_at = NULL,
        last_error = NULL,
        updated_at = EXCLUDED.updated_at`
    )
    .run(
      connectionId,
      userId,
      input.email.trim().toLowerCase(),
      encrypted,
      input.calendarId?.trim() || "primary",
      input.scopes,
      now,
      now
    );

  await recordGoogleCalendarAudit(db, {
    userId,
    actorUserId: userId,
    eventType: "OAUTH_CONNECTED",
    status: "SUCCESS",
    details: `Connected Google Calendar (${input.email.trim().toLowerCase()})`,
  });
}

export async function getGoogleCalendarConnectionStatus(
  userId: string,
  dbClient?: DbClient
): Promise<GoogleConnectionPublicStatus> {
  const cfg = getGoogleOAuthConfig();
  const db = dbClient ?? (await getDb());
  const row = (await db
    .prepare(
      `SELECT google_account_email, calendar_id, connection_status, connected_at,
              last_synced_at, revoked_at, last_error
       FROM google_calendar_connections
       WHERE user_id = ?
       LIMIT 1`
    )
    .get(userId)) as Record<string, unknown> | undefined;

  if (!row) {
    return {
      oauthConfigured: cfg.configured,
      connected: false,
      connectionStatus: "NOT_CONNECTED",
      googleAccountEmail: null,
      calendarId: "primary",
      connectedAt: null,
      lastSyncedAt: null,
      revokedAt: null,
      lastError: null,
    };
  }

  const status = String(row.connection_status) as GoogleCalendarConnectionStatus;
  return {
    oauthConfigured: cfg.configured,
    connected: status === "CONNECTED",
    connectionStatus: status,
    googleAccountEmail: row.google_account_email ? String(row.google_account_email) : null,
    calendarId: row.calendar_id ? String(row.calendar_id) : "primary",
    connectedAt: row.connected_at ? String(row.connected_at) : null,
    lastSyncedAt: row.last_synced_at ? String(row.last_synced_at) : null,
    revokedAt: row.revoked_at ? String(row.revoked_at) : null,
    lastError: row.last_error ? String(row.last_error) : null,
  };
}

export async function disconnectGoogleCalendar(
  userId: string,
  actorUserId: string,
  dbClient?: DbClient
): Promise<{ ok: true }> {
  const db = dbClient ?? (await getDb());
  const row = (await db
    .prepare(
      `SELECT encrypted_refresh_token FROM google_calendar_connections WHERE user_id = ? LIMIT 1`
    )
    .get(userId)) as { encrypted_refresh_token?: string } | undefined;

  if (row?.encrypted_refresh_token && row.encrypted_refresh_token !== "DISCONNECTED") {
    try {
      const refreshToken = decryptRefreshToken(row.encrypted_refresh_token);
      await fetch(`${GOOGLE_REVOKE_ENDPOINT}?token=${encodeURIComponent(refreshToken)}`, {
        method: "POST",
      }).catch(() => {});
    } catch {
      // Best-effort token revocation
    }
  }

  const now = new Date().toISOString();
  await db
    .prepare(
      `UPDATE google_calendar_connections
       SET connection_status = 'DISCONNECTED',
           encrypted_refresh_token = 'DISCONNECTED',
           revoked_at = ?,
           last_error = NULL,
           updated_at = ?
       WHERE user_id = ?`
    )
    .run(now, now, userId);

  await recordGoogleCalendarAudit(db, {
    userId,
    actorUserId,
    eventType: "OAUTH_DISCONNECTED",
    status: "SUCCESS",
    details: "Disconnected Google Calendar from staff portal",
  });

  return { ok: true };
}

async function refreshAccessTokenForUser(
  db: DbClient,
  userId: string,
  taskId?: string,
  grievanceId?: string
): Promise<
  | { ok: true; accessToken: string; calendarId: string; googleEmail: string }
  | { ok: false; status: "NOT_CONNECTED" | "REVOKED" | "FAILED"; error: string }
> {
  const row = (await db
    .prepare(
      `SELECT google_account_email, encrypted_refresh_token, calendar_id, connection_status
       FROM google_calendar_connections
       WHERE user_id = ?
       LIMIT 1`
    )
    .get(userId)) as Record<string, unknown> | undefined;

  if (!row || String(row.connection_status) === "DISCONNECTED") {
    return {
      ok: false,
      status: "NOT_CONNECTED",
      error: "Staff member has not connected Google Calendar.",
    };
  }
  if (String(row.connection_status) === "REVOKED" || String(row.connection_status) === "EXPIRED") {
    return {
      ok: false,
      status: "REVOKED",
      error: "Google Calendar authorization was revoked or expired. Please reconnect.",
    };
  }

  const cfg = getGoogleOAuthConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      status: "FAILED",
      error: "Google Calendar OAuth environment variables are not configured on the server.",
    };
  }

  let refreshToken: string;
  try {
    refreshToken = decryptRefreshToken(String(row.encrypted_refresh_token));
  } catch {
    return {
      ok: false,
      status: "REVOKED",
      error: "Stored Google Calendar token could not be decrypted. Please reconnect.",
    };
  }

  const res = await fetchWithRetry(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }).toString(),
  });

  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };

  if (!res.ok || !json.access_token) {
    const errCode = json.error || "";
    const isRevoked = errCode === "invalid_grant" || res.status === 401;
    const now = new Date().toISOString();
    const msg = json.error_description || json.error || `Token refresh failed (${res.status})`;

    if (isRevoked) {
      await db
        .prepare(
          `UPDATE google_calendar_connections
           SET connection_status = 'REVOKED', revoked_at = ?, last_error = ?, updated_at = ?
           WHERE user_id = ?`
        )
        .run(now, msg, now, userId);
      await recordGoogleCalendarAudit(db, {
        taskId,
        grievanceId,
        userId,
        eventType: "OAUTH_REVOKED",
        status: "FAILED",
        details: msg,
      });
      return {
        ok: false,
        status: "REVOKED",
        error: "Google Calendar authorization was revoked. Staff member must reconnect.",
      };
    }

    await db
      .prepare(`UPDATE google_calendar_connections SET last_error = ?, updated_at = ? WHERE user_id = ?`)
      .run(msg, now, userId);
    return { ok: false, status: "FAILED", error: msg };
  }

  return {
    ok: true,
    accessToken: json.access_token,
    calendarId: String(row.calendar_id || "primary"),
    googleEmail: String(row.google_account_email || ""),
  };
}

export function buildGoogleCalendarEventPayload(params: {
  taskId: string;
  grievanceId: string;
  departmentId: string;
  departmentName: string;
  title: string;
  instructions: string;
  priority: PriorityLevel;
  status: StaffTaskStatus;
  assignedByName: string;
  taskDate?: string | null;
  dueDate?: string | null;
  dueTime?: string | null;
  createdAt: string;
  staffEmail?: string | null;
  connectedGoogleEmail?: string | null;
  appBaseUrl?: string;
}): Record<string, unknown> {
  const cleanTitle = sanitizeCalendarText(params.title, 180) || `Task ${params.taskId}`;
  const titlePrefix =
    params.status === "Completed"
      ? "[Completed] "
      : params.status === "Evidence Submitted" || params.status === "Under Review"
        ? "[Submitted] "
        : "";

  const startDateRaw = (params.taskDate || params.createdAt.slice(0, 10)).trim();
  const endDateRaw = (params.dueDate || startDateRaw.slice(0, 10)).trim();
  const hasSpecificTime =
    startDateRaw.includes("T") || Boolean(params.dueTime && /^\d{2}:\d{2}/.test(params.dueTime.trim()));

  const portalTaskUrl = `${getAppBaseUrl(params.appBaseUrl)}/field-staff/tasks/${encodeURIComponent(
    params.taskId
  )}`;

  const descriptionLines = [
    `Assigned by: ${sanitizeCalendarText(params.assignedByName, 120) || "Department Officer"}`,
    `Department: ${sanitizeCalendarText(params.departmentName, 120) || params.departmentId}`,
    `Priority: ${params.priority}`,
    `Task ID: ${params.taskId}`,
    `Status: ${params.status}`,
  ];
  if (!hasSpecificTime && params.dueTime) {
    descriptionLines.push(`Due Time: ${sanitizeCalendarText(params.dueTime, 20)}`);
  }
  const cleanInstructions = sanitizeCalendarText(params.instructions, 900);
  if (cleanInstructions) {
    descriptionLines.push("", cleanInstructions);
  }
  descriptionLines.push("", "Open task in portal:", portalTaskUrl);

  let start: Record<string, string>;
  let end: Record<string, string>;
  if (hasSpecificTime) {
    const startIso = normalizeIstDateTime(startDateRaw, "09:00");
    const endIso = normalizeIstDateTime(
      endDateRaw.slice(0, 10),
      params.dueTime || "18:00",
      "18:00"
    );
    start = { dateTime: startIso, timeZone: "Asia/Kolkata" };
    end = {
      dateTime: new Date(endIso) > new Date(startIso) ? endIso : normalizeIstDateTime(endDateRaw.slice(0, 10), "23:59", "23:59"),
      timeZone: "Asia/Kolkata",
    };
  } else {
    const startDateOnly = startDateRaw.slice(0, 10);
    const endDateOnly = endDateRaw.slice(0, 10) >= startDateOnly ? endDateRaw.slice(0, 10) : startDateOnly;
    start = { date: startDateOnly };
    end = { date: addOneDayIsoDate(endDateOnly) };
  }

  const payload: Record<string, unknown> = {
    summary: `${titlePrefix}${cleanTitle}`.slice(0, 220),
    description: descriptionLines.join("\n"),
    start,
    end,
    colorId: PRIORITY_COLOR_MAP[params.priority] ?? "5",
    reminders: {
      useDefault: false,
      overrides: [
        { method: "popup", minutes: 1440 }, // 1 day before
        { method: "popup", minutes: 60 },   // 1 hour before
        { method: "popup", minutes: 10 },   // 10 minutes before
      ],
    },
    extendedProperties: {
      private: {
        samadhanTaskId: params.taskId,
        grievanceId: params.grievanceId,
        departmentId: params.departmentId,
      },
    },
  };

  const candidateEmail = params.staffEmail?.trim().toLowerCase();
  const connectedEmail = params.connectedGoogleEmail?.trim().toLowerCase();
  if (
    candidateEmail &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidateEmail) &&
    !candidateEmail.endsWith(".invalid") &&
    candidateEmail !== connectedEmail
  ) {
    payload.attendees = [{ email: candidateEmail }];
  }

  return payload;
}

/**
 * Create or update the matching Google Calendar event for a portal staff task.
 */
export async function syncTaskToGoogleCalendar(
  taskId: string,
  actorUserId?: string | null,
  options?: { requestOrigin?: string; dbClient?: DbClient }
): Promise<GoogleSyncResult> {
  const db = options?.dbClient ?? (await getDb());
  const row = (await db
    .prepare(
      `SELECT st.*, d.department_name,
              u_staff.email_demo AS staff_email,
              u_off.full_name AS assigned_by_name
       FROM staff_tasks st
       LEFT JOIN departments d ON d.department_id = st.department_id
       LEFT JOIN users u_staff ON u_staff.user_id = st.assigned_user_id
       LEFT JOIN users u_off ON u_off.user_id = st.assigned_by_user_id
       WHERE st.task_id = ?
       LIMIT 1`
    )
    .get(taskId)) as Record<string, unknown> | undefined;

  if (!row) {
    return {
      ok: false,
      syncStatus: "FAILED",
      error: `Task ${taskId} no longer exists.`,
    };
  }

  const staffUserId = row.assigned_user_id ? String(row.assigned_user_id) : "";
  const grievanceId = String(row.grievance_id);
  const status = String(row.status) as StaffTaskStatus;

  if (status === "Cancelled" && row.google_event_id && staffUserId) {
    return removeTaskFromGoogleCalendar(
      taskId,
      staffUserId,
      String(row.google_event_id),
      row.google_calendar_id ? String(row.google_calendar_id) : "primary",
      actorUserId,
      { dbClient: db, markCancelled: true, grievanceId }
    );
  }

  if (!staffUserId) {
    return {
      ok: false,
      syncStatus: "NOT_CONNECTED",
      warning: "No assigned staff user ID on this task.",
    };
  }

  const tokenRes = await refreshAccessTokenForUser(db, staffUserId, taskId, grievanceId);
  const now = new Date().toISOString();

  if (!tokenRes.ok) {
    const syncStatus: GoogleCalendarSyncStatus =
      tokenRes.status === "NOT_CONNECTED" ? "NOT_CONNECTED" : "FAILED";
    await db
      .prepare(
        `UPDATE staff_tasks
         SET google_sync_status = ?, google_sync_error = ?, updated_at = ?
         WHERE task_id = ?`
      )
      .run(syncStatus, tokenRes.error, now, taskId);

    await recordGoogleCalendarAudit(db, {
      taskId,
      grievanceId,
      userId: staffUserId,
      actorUserId: actorUserId ?? null,
      eventType: "SYNC_FAILED",
      status: tokenRes.status === "NOT_CONNECTED" ? "SKIPPED" : "FAILED",
      details: tokenRes.error,
    });

    return {
      ok: false,
      syncStatus,
      warning: tokenRes.status === "NOT_CONNECTED" ? tokenRes.error : undefined,
      error: tokenRes.status === "NOT_CONNECTED" ? undefined : tokenRes.error,
    };
  }

  const eventPayload = buildGoogleCalendarEventPayload({
    taskId,
    grievanceId,
    departmentId: String(row.department_id),
    departmentName: String(row.department_name || row.department_id),
    title: String(row.title),
    instructions: String(row.instructions || ""),
    priority: (String(row.priority || "MEDIUM") as PriorityLevel),
    status,
    assignedByName: String(row.assigned_by_name || "Department Officer"),
    taskDate: row.task_date ? String(row.task_date) : null,
    dueDate: row.due_date ? String(row.due_date) : null,
    dueTime: row.due_time ? String(row.due_time) : null,
    createdAt: String(row.created_at),
    staffEmail: row.staff_email ? String(row.staff_email) : null,
    connectedGoogleEmail: tokenRes.googleEmail,
    appBaseUrl: options?.requestOrigin,
  });

  const existingEventId = row.google_event_id ? String(row.google_event_id) : null;
  const calendarId = encodeURIComponent(tokenRes.calendarId || "primary");

  try {
    let apiRes: Response;
    let isCreate = !existingEventId;

    if (existingEventId) {
      apiRes = await fetchWithRetry(
        `${GOOGLE_CALENDAR_API_BASE}/calendars/${calendarId}/events/${encodeURIComponent(
          existingEventId
        )}`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${tokenRes.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(eventPayload),
        }
      );

      // If the Google event was manually deleted by the user, re-create it cleanly
      if (apiRes.status === 404 || apiRes.status === 410) {
        isCreate = true;
        apiRes = await fetchWithRetry(
          `${GOOGLE_CALENDAR_API_BASE}/calendars/${calendarId}/events`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${tokenRes.accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(eventPayload),
          }
        );
      }
    } else {
      apiRes = await fetchWithRetry(
        `${GOOGLE_CALENDAR_API_BASE}/calendars/${calendarId}/events`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${tokenRes.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(eventPayload),
        }
      );
    }

    const eventJson = (await apiRes.json().catch(() => ({}))) as {
      id?: string;
      htmlLink?: string;
      error?: { message?: string };
    };

    if (!apiRes.ok || !eventJson.id) {
      const errMsg = eventJson.error?.message || `Google Calendar API error (${apiRes.status})`;
      await db
        .prepare(
          `UPDATE staff_tasks
           SET google_sync_status = 'FAILED', google_sync_error = ?, updated_at = ?
           WHERE task_id = ?`
        )
        .run(errMsg, now, taskId);
      await recordGoogleCalendarAudit(db, {
        taskId,
        grievanceId,
        userId: staffUserId,
        actorUserId: actorUserId ?? null,
        eventType: "SYNC_FAILED",
        status: "FAILED",
        details: errMsg,
      });
      return { ok: false, syncStatus: "FAILED", error: errMsg };
    }

    await db
      .prepare(
        `UPDATE staff_tasks
         SET google_event_id = ?,
             google_calendar_id = ?,
             google_event_link = ?,
             google_sync_status = 'SYNCED',
             google_sync_error = NULL,
             google_last_synced_at = ?
         WHERE task_id = ?`
      )
      .run(
        eventJson.id,
        tokenRes.calendarId || "primary",
        eventJson.htmlLink ?? null,
        now,
        taskId
      );

    await db
      .prepare(
        `UPDATE google_calendar_connections
         SET last_synced_at = ?, last_error = NULL, updated_at = ?
         WHERE user_id = ?`
      )
      .run(now, now, staffUserId);

    await recordGoogleCalendarAudit(db, {
      taskId,
      grievanceId,
      userId: staffUserId,
      actorUserId: actorUserId ?? null,
      eventType: isCreate ? "GOOGLE_EVENT_CREATED" : "GOOGLE_EVENT_UPDATED",
      status: "SUCCESS",
      details: `${isCreate ? "Created" : "Updated"} Google event ${eventJson.id}`,
    });

    return {
      ok: true,
      syncStatus: "SYNCED",
      googleEventId: eventJson.id,
      googleEventLink: eventJson.htmlLink ?? null,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Google Calendar sync failed.";
    await db
      .prepare(
        `UPDATE staff_tasks
         SET google_sync_status = 'FAILED', google_sync_error = ?, updated_at = ?
         WHERE task_id = ?`
      )
      .run(errMsg, now, taskId);
    await recordGoogleCalendarAudit(db, {
      taskId,
      grievanceId,
      userId: staffUserId,
      actorUserId: actorUserId ?? null,
      eventType: "SYNC_FAILED",
      status: "FAILED",
      details: errMsg,
    });
    return { ok: false, syncStatus: "FAILED", error: errMsg };
  }
}

export async function removeTaskFromGoogleCalendar(
  taskId: string,
  staffUserId: string,
  googleEventId: string,
  googleCalendarId = "primary",
  actorUserId?: string | null,
  options?: { dbClient?: DbClient; markCancelled?: boolean; grievanceId?: string }
): Promise<GoogleSyncResult> {
  const db = options?.dbClient ?? (await getDb());
  const now = new Date().toISOString();
  const tokenRes = await refreshAccessTokenForUser(
    db,
    staffUserId,
    taskId,
    options?.grievanceId
  );

  if (!tokenRes.ok) {
    if (options?.markCancelled) {
      await db
        .prepare(
          `UPDATE staff_tasks
           SET google_sync_status = 'CANCELLED', google_sync_error = ?, updated_at = ?
           WHERE task_id = ?`
        )
        .run(tokenRes.error, now, taskId);
    }
    return {
      ok: false,
      syncStatus: options?.markCancelled ? "CANCELLED" : "FAILED",
      warning: tokenRes.error,
    };
  }

  try {
    const res = await fetchWithRetry(
      `${GOOGLE_CALENDAR_API_BASE}/calendars/${encodeURIComponent(
        googleCalendarId || tokenRes.calendarId || "primary"
      )}/events/${encodeURIComponent(googleEventId)}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${tokenRes.accessToken}` },
      }
    );

    if (!res.ok && res.status !== 404 && res.status !== 410) {
      const errMsg = `Failed to delete Google event (${res.status})`;
      await recordGoogleCalendarAudit(db, {
        taskId,
        grievanceId: options?.grievanceId ?? null,
        userId: staffUserId,
        actorUserId: actorUserId ?? null,
        eventType: "SYNC_FAILED",
        status: "FAILED",
        details: errMsg,
      });
      return { ok: false, syncStatus: "FAILED", error: errMsg };
    }

    if (options?.markCancelled) {
      await db
        .prepare(
          `UPDATE staff_tasks
           SET google_event_id = NULL,
               google_event_link = NULL,
               google_sync_status = 'CANCELLED',
               google_sync_error = NULL,
               google_last_synced_at = ?
           WHERE task_id = ?`
        )
        .run(now, taskId);
    }

    await recordGoogleCalendarAudit(db, {
      taskId,
      grievanceId: options?.grievanceId ?? null,
      userId: staffUserId,
      actorUserId: actorUserId ?? null,
      eventType: "GOOGLE_EVENT_DELETED",
      status: "SUCCESS",
      details: `Deleted Google Calendar event ${googleEventId}`,
    });

    return { ok: true, syncStatus: options?.markCancelled ? "CANCELLED" : "SYNCED" };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Failed to delete Google event.";
    return { ok: false, syncStatus: "FAILED", error: errMsg };
  }
}

export async function syncAllPendingTasksForStaff(
  staffUserId: string,
  actorUserId?: string | null,
  requestOrigin?: string
): Promise<{ total: number; synced: number; failed: number }> {
  const db = await getDb();
  const rows = (await db
    .prepare(
      `SELECT task_id FROM staff_tasks
       WHERE assigned_user_id = ? AND status NOT IN ('Cancelled')
       ORDER BY created_at DESC
       LIMIT 50`
    )
    .all(staffUserId)) as Array<{ task_id: string }>;

  let synced = 0;
  let failed = 0;
  for (const r of rows) {
    const res = await syncTaskToGoogleCalendar(r.task_id, actorUserId ?? staffUserId, {
      requestOrigin,
      dbClient: db,
    });
    if (res.ok) synced += 1;
    else if (res.syncStatus === "FAILED") failed += 1;
  }
  return { total: rows.length, synced, failed };
}
