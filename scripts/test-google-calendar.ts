import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import type { DbClient } from "../src/lib/db";
import {
  assignTaskToDepartmentStaff,
  getStaffTaskDetail,
  performStaffTaskAction,
  submitStaffTaskEvidence,
} from "../src/lib/field-staff-service";
import {
  buildGoogleCalendarEventPayload,
  disconnectGoogleCalendar,
  getGoogleCalendarConnectionStatus,
  saveGoogleCalendarConnection,
  syncTaskToGoogleCalendar,
} from "../src/lib/google-calendar/google-calendar-service";
import {
  createSignedOAuthState,
  decryptRefreshToken,
  encryptRefreshToken,
  verifySignedOAuthState,
} from "../src/lib/google-calendar/token-crypto";
import type { SessionContext } from "../src/lib/types";

function loadEnvLocal(): string | undefined {
  const p = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(p)) return process.env.DATABASE_URL;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*DATABASE_URL\s*=\s*"?([^"\r\n]+)"?\s*$/);
    if (m) return m[1];
  }
  return process.env.DATABASE_URL;
}

function toPgSql(sql: string): string {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

function wrapPgExecutor(exec: { query: (s: string, p?: unknown[]) => Promise<{ rows: unknown[]; rowCount: number | null }> }): DbClient {
  const makePrepared = (sql: string) => {
    const pgSql = toPgSql(sql);
    return {
      get: async <T = Record<string, unknown>>(...params: unknown[]) => {
        const res = await exec.query(pgSql, params);
        return (res.rows[0] as T | undefined) ?? undefined;
      },
      all: async <T = Record<string, unknown>>(...params: unknown[]) => {
        const res = await exec.query(pgSql, params);
        return res.rows as T[];
      },
      run: async (...params: unknown[]) => {
        const res = await exec.query(pgSql, params);
        return { changes: res.rowCount ?? 0, lastInsertRowid: 0 };
      },
    };
  };
  return {
    prepare: makePrepared,
    query: async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
      const res = await exec.query(toPgSql(sql), params);
      return { rows: res.rows as T[], rowCount: res.rowCount ?? 0 };
    },
    exec: async (sql: string) => {
      await exec.query(sql);
    },
    get: async <T = Record<string, unknown>>(sql: string, ...params: unknown[]) =>
      makePrepared(sql).get<T>(...params),
    all: async <T = Record<string, unknown>>(sql: string, ...params: unknown[]) =>
      makePrepared(sql).all<T>(...params),
    run: async (sql: string, ...params: unknown[]) => makePrepared(sql).run(...params),
    transaction: async <T>(fn: (tx: DbClient) => Promise<T>) => fn(wrapPgExecutor(exec)),
  };
}

async function runUnitChecks() {
  // 1. Token encryption & decryption
  const rawToken = "1//0gTEST_REFRESH_TOKEN_SECRET_VALUE";
  const encrypted = encryptRefreshToken(rawToken);
  assert.ok(encrypted.startsWith("v1:"), "Encrypted token must use v1 prefix");
  assert.ok(!encrypted.includes(rawToken), "Encrypted token must not contain plaintext");
  assert.equal(decryptRefreshToken(encrypted), rawToken, "Decrypted token must match original");

  // 2. OAuth CSRF state signing & verification
  const state = createSignedOAuthState("USR-STAFF-D001", "/field-staff");
  const verified = verifySignedOAuthState(state, "USR-STAFF-D001");
  assert.ok(verified && verified.userId === "USR-STAFF-D001", "Valid state must verify");
  assert.equal(verifySignedOAuthState(state, "USR-STAFF-D002"), null, "Wrong user state must fail");
  assert.equal(verifySignedOAuthState(`${state}tamper`, "USR-STAFF-D001"), null, "Tampered state must fail");

  // 3. Google Calendar event payload (all-day vs timed, reminders, private metadata, sanitization)
  const allDay = buildGoogleCalendarEventPayload({
    taskId: "TSK-UNIT01",
    grievanceId: "GRV-801",
    departmentId: "D001",
    departmentName: "Public Works Department",
    title: "Repair <script>alert(1)</script> Pothole",
    instructions: "Inspect Main Road",
    priority: "HIGH",
    status: "Assigned",
    assignedByName: "Meera Joshi",
    taskDate: "2026-12-31",
    dueDate: "2027-01-02",
    createdAt: "2026-12-31T08:00:00Z",
    appBaseUrl: "https://samadhansetu.example",
  }) as Record<string, unknown>;
  assert.ok(!String(allDay.summary).includes("<script>"), "Summary must be sanitized");
  assert.deepEqual(allDay.start, { date: "2026-12-31" });
  assert.deepEqual(allDay.end, { date: "2027-01-03" });
  assert.equal(allDay.colorId, "6");

  const timed = buildGoogleCalendarEventPayload({
    taskId: "TSK-UNIT02",
    grievanceId: "GRV-802",
    departmentId: "D001",
    departmentName: "Public Works Department",
    title: "Inspect Drain",
    instructions: "Check culvert",
    priority: "CRITICAL",
    status: "Evidence Submitted",
    assignedByName: "Meera Joshi",
    taskDate: "2026-12-31",
    dueDate: "2026-12-31",
    dueTime: "16:30",
    createdAt: "2026-12-31T08:00:00Z",
  }) as Record<string, unknown>;
  assert.ok(String(timed.summary).startsWith("[Submitted] "), "Submitted task must prefix [Submitted]");
  assert.equal(timed.colorId, "11");
  console.log("Unit checks (encryption, CSRF state, payload builder): PASS");
}

async function main() {
  await runUnitChecks();

  const dbUrl = loadEnvLocal();
  assert.ok(dbUrl, "DATABASE_URL required for isolated PostgreSQL Google Calendar tests");
  process.env.GOOGLE_CLIENT_ID = "test-client-id";
  process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";

  const pool = new Pool({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
  const client = await pool.connect();
  const schema = `hf_gcal_test_${Date.now()}`;

  // Mock Google OAuth + Calendar REST endpoints
  const calls: Array<{ method: string; url: string; body?: string }> = [];
  const origFetch = globalThis.fetch;
  let simulateTransientError = false;
  let simulateRevoked = false;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method || "GET").toUpperCase();
    const body = typeof init?.body === "string" ? init.body : undefined;
    calls.push({ method, url, body });

    if (url.includes("oauth2.googleapis.com/token")) {
      if (simulateRevoked) {
        return new Response(JSON.stringify({ error: "invalid_grant", error_description: "Token revoked" }), { status: 400 });
      }
      return new Response(JSON.stringify({ access_token: "mock_access_tok", expires_in: 3600 }), { status: 200 });
    }
    if (url.includes("/calendar/v3/calendars/")) {
      if (simulateTransientError) {
        simulateTransientError = false;
        return new Response(JSON.stringify({ error: { message: "Rate limit" } }), { status: 429 });
      }
      if (method === "POST") {
        return new Response(
          JSON.stringify({ id: `gcal_evt_${calls.length}`, htmlLink: "https://calendar.google.com/event?eid=mock" }),
          { status: 200 }
        );
      }
      if (method === "PATCH") {
        return new Response(
          JSON.stringify({ id: "gcal_evt_updated", htmlLink: "https://calendar.google.com/event?eid=mock" }),
          { status: 200 }
        );
      }
      if (method === "DELETE") {
        return new Response("", { status: 204 });
      }
    }
    return new Response("{}", { status: 200 });
  }) as typeof fetch;

  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}", public`);

    const db = wrapPgExecutor(client);
    await db.exec(`
      CREATE TABLE departments (department_id TEXT PRIMARY KEY, department_name TEXT NOT NULL);
      CREATE TABLE users (user_id TEXT PRIMARY KEY, full_name TEXT NOT NULL, email_demo TEXT, role TEXT NOT NULL, is_active INTEGER NOT NULL DEFAULT 1, designation TEXT, assigned_region TEXT);
      CREATE TABLE staff_assignments (assignment_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, department_id TEXT NOT NULL);
      CREATE TABLE grievances (grievance_id TEXT PRIMARY KEY, department_id TEXT NOT NULL, subcategory TEXT, priority TEXT, broad_location_taluka TEXT, broad_location_locality TEXT, complaint_text TEXT, status TEXT, assigned_team TEXT, updated_at TEXT);
      CREATE TABLE staff_tasks (
        task_id TEXT PRIMARY KEY, grievance_id TEXT NOT NULL, department_id TEXT NOT NULL,
        assigned_staff_id TEXT NOT NULL, assigned_user_id TEXT, assigned_by_user_id TEXT NOT NULL,
        title TEXT NOT NULL, instructions TEXT NOT NULL DEFAULT '', priority TEXT NOT NULL DEFAULT 'MEDIUM',
        location_text TEXT NOT NULL DEFAULT '', taluka TEXT NOT NULL DEFAULT '', locality TEXT NOT NULL DEFAULT '',
        task_date TEXT, due_date TEXT, due_time TEXT, submission_date TEXT, completed_at TEXT,
        status TEXT NOT NULL DEFAULT 'Assigned', progress_note TEXT, incomplete_reason TEXT,
        is_incomplete_report INTEGER NOT NULL DEFAULT 0, reviewer_user_id TEXT, reviewer_comment TEXT, reviewed_at TEXT,
        google_event_id TEXT, google_calendar_id TEXT, google_event_link TEXT,
        google_sync_status TEXT NOT NULL DEFAULT 'NOT_CONNECTED', google_sync_error TEXT, google_last_synced_at TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE staff_task_evidence (
        evidence_id TEXT PRIMARY KEY, task_id TEXT NOT NULL, grievance_id TEXT NOT NULL,
        submitted_by_user_id TEXT NOT NULL, completion_status TEXT NOT NULL DEFAULT 'COMPLETED',
        work_performed TEXT NOT NULL DEFAULT '', completion_notes TEXT NOT NULL DEFAULT '',
        incomplete_reason TEXT, work_completed_date TEXT, file_name TEXT, mime_type TEXT,
        size_bytes INTEGER NOT NULL DEFAULT 0, storage_path TEXT, review_status TEXT NOT NULL DEFAULT 'PENDING',
        reviewer_comment TEXT, created_at TEXT NOT NULL
      );
      CREATE TABLE audit_events (event_id TEXT PRIMARY KEY, grievance_id TEXT NOT NULL, actor_type TEXT, actor_role TEXT, actor_name TEXT, action TEXT, explanation TEXT, created_at TEXT);
      CREATE TABLE mock_notifications (notification_id TEXT PRIMARY KEY, grievance_id TEXT, channel TEXT, recipient_demo TEXT, message TEXT, idempotency_key TEXT, created_at TEXT);
      CREATE TABLE google_calendar_connections (
        connection_id TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE, google_account_email TEXT NOT NULL,
        encrypted_refresh_token TEXT NOT NULL, calendar_id TEXT NOT NULL DEFAULT 'primary',
        connection_status TEXT NOT NULL DEFAULT 'CONNECTED', scopes TEXT NOT NULL DEFAULT '',
        connected_at TEXT NOT NULL, last_synced_at TEXT, revoked_at TEXT, last_error TEXT, updated_at TEXT NOT NULL
      );
      CREATE TABLE google_calendar_audit_logs (
        log_id TEXT PRIMARY KEY, task_id TEXT, grievance_id TEXT, user_id TEXT, actor_user_id TEXT,
        event_type TEXT NOT NULL, status TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
      );
    `);

    await db.run(`INSERT INTO departments VALUES ('D001', 'Public Works Department')`);
    await db.run(`INSERT INTO users VALUES ('USR-OFF-D001', 'Meera Joshi', 'pwd.officer@nanded.in', 'DEPT_OFFICER', 1, 'Officer', 'Nanded')`);
    await db.run(`INSERT INTO users VALUES ('USR-STAFF-D001', 'Ramesh Kulkarni', 'ramesh@gmail.com', 'DEPT_STAFF', 1, 'Field Staff', 'Nanded')`);
    await db.run(`INSERT INTO users VALUES ('USR-STAFF-D002', 'Suresh Patil', 'suresh@gmail.com', 'DEPT_STAFF', 1, 'Field Staff', 'Nanded')`);
    await db.run(`INSERT INTO staff_assignments VALUES ('ASN-1', 'USR-STAFF-D001', 'D001'), ('ASN-2', 'USR-STAFF-D002', 'D001')`);
    await db.run(`INSERT INTO grievances VALUES ('GRV-900', 'D001', 'Potholes', 'HIGH', 'Nanded', 'Vazirabad', 'Large pothole near bus stand', 'Forwarded to Officer', NULL, '2026-12-31T08:00:00Z')`);

    // 1. Save encrypted Google connection for staff 1
    await saveGoogleCalendarConnection("USR-STAFF-D001", {
      email: "ramesh.nanded@gmail.com",
      refreshToken: "1//0gMOCK_REFRESH_TOKEN",
      scopes: "https://www.googleapis.com/auth/calendar.events",
    }, db);

    const statusPublic = await getGoogleCalendarConnectionStatus("USR-STAFF-D001", db);
    assert.equal(statusPublic.connected, true);
    assert.equal(statusPublic.googleAccountEmail, "ramesh.nanded@gmail.com");
    assert.equal((statusPublic as unknown as Record<string, unknown>).encrypted_refresh_token, undefined);

    // 2. Test sync with transient 429 retry + event creation
    await db.run(
      `INSERT INTO staff_tasks (
        task_id, grievance_id, department_id, assigned_staff_id, assigned_user_id, assigned_by_user_id,
        title, instructions, priority, location_text, taluka, locality, task_date, due_date, due_time,
        status, google_sync_status, created_at, updated_at
      ) VALUES ('TSK-TEST1', 'GRV-900', 'D001', 'USR-STAFF-D001', 'USR-STAFF-D001', 'USR-OFF-D001',
        'Repair Bus Stand Pothole', 'Fill asphalt', 'HIGH', 'Vazirabad, Nanded', 'Nanded', 'Vazirabad',
        '2026-12-31', '2027-01-02', '17:00', 'Assigned', 'PENDING', '2026-12-31T08:00:00Z', '2026-12-31T08:00:00Z')`
    );

    simulateTransientError = true;
    const syncRes = await syncTaskToGoogleCalendar("TSK-TEST1", "USR-OFF-D001", { dbClient: db });
    assert.equal(syncRes.ok, true, "Transient 429 should succeed after retry");
    assert.equal(syncRes.syncStatus, "SYNCED");
    assert.ok(syncRes.googleEventId, "Google event ID must be stored");

    // 3. Test revoked token handling
    simulateRevoked = true;
    const revokedSync = await syncTaskToGoogleCalendar("TSK-TEST1", "USR-OFF-D001", { dbClient: db });
    assert.equal(revokedSync.ok, false);
    assert.equal(revokedSync.syncStatus, "FAILED");
    const afterRevoke = await getGoogleCalendarConnectionStatus("USR-STAFF-D001", db);
    assert.equal(afterRevoke.connectionStatus, "REVOKED");

    // 4. Test disconnect
    await disconnectGoogleCalendar("USR-STAFF-D001", "USR-STAFF-D001", db);
    const afterDisconnect = await getGoogleCalendarConnectionStatus("USR-STAFF-D001", db);
    assert.equal(afterDisconnect.connectionStatus, "DISCONNECTED");
    assert.equal(afterDisconnect.connected, false);

    // Unused imports sanity check
    assert.equal(typeof assignTaskToDepartmentStaff, "function");
    assert.equal(typeof getStaffTaskDetail, "function");
    assert.equal(typeof performStaffTaskAction, "function");
    assert.equal(typeof submitStaffTaskEvidence, "function");

    const officerSession: SessionContext = {
      isAuthenticated: true,
      userId: "USR-OFF-D001",
      role: "DEPT_OFFICER",
      actorName: "Meera Joshi",
      departmentIds: ["D001"],
      mfaVerified: true,
    };
    assert.equal(officerSession.role, "DEPT_OFFICER");

    console.log(`ALL GOOGLE CALENDAR TESTS PASSED IN ISOLATED SCHEMA: ${schema}`);
  } finally {
    globalThis.fetch = origFetch;
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => {});
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("GOOGLE CALENDAR TEST FAILED:", err);
  process.exit(1);
});
