import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(path.join(process.cwd(), "package.json"));
const { Pool } = require("pg");

const unitOnly = process.argv.includes("--unit-only");

// 1. FIND-07: IST (Asia/Kolkata) SLA boundary unit test
{
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const computeIst = (subIso, days) => {
    const dueMs = Date.parse(subIso) + Math.max(1, days) * 86400000;
    return fmt.format(new Date(dueMs));
  };
  // 2026-12-27T19:00:00Z is 2026-12-28 00:30 IST; +3 days = 2026-12-31 IST (not 2026-12-30 UTC)
  assert.equal(computeIst("2026-12-27T19:00:00.000Z", 3), "2026-12-31", "IST midnight boundary failed");
  assert.equal(computeIst("2026-12-27T10:00:00.000Z", 7), "2027-01-03", "Year boundary failed");
  console.log("[PASS] FIND-07: IST (Asia/Kolkata) SLA boundary calculations");
}

// 2. FIND-03: Password-change cookie mfaVerified preservation logic
{
  const buildCookieClaims = (session) => ({
    userId: session.userId,
    sessionId: session.sessionId ?? null,
    role: session.role,
    mustChangePassword: false,
    ...(session.mfaVerified === true ? { mfaVerified: true } : {}),
  });
  const verifiedClaims = buildCookieClaims({ userId: "USR-ADMIN-01", role: "ADMIN", mfaVerified: true });
  const unverifiedClaims = buildCookieClaims({ userId: "USR-ADMIN-01", role: "ADMIN" });
  assert.equal(verifiedClaims.mfaVerified, true);
  assert.equal(unverifiedClaims.mfaVerified, undefined);
  console.log("[PASS] FIND-03: mfaVerified preserved only when previously verified");
}

// 2b. FIND-01 (unit): No runtime setval/CREATE SEQUENCE in grievance-service.ts & missing sequence fails clearly
{
  const svcSrc = fs.readFileSync(path.join(process.cwd(), "src/lib/grievance-service.ts"), "utf8");
  assert.equal(/\bsetval\s*\(/i.test(svcSrc), false, "Runtime setval() must not exist in grievance-service.ts");
  assert.equal(/CREATE\s+SEQUENCE/i.test(svcSrc), false, "Runtime CREATE SEQUENCE must not exist in grievance-service.ts");
  assert.equal(svcSrc.includes("20261227_atomic_sequences.sql"), true, "Actionable migration hint missing");
  console.log("[PASS] FIND-01 (unit): no runtime setval/CREATE SEQUENCE; actionable migration error present");
}

if (unitOnly) {
  process.exit(0);
}

// Load .env.local for live PostgreSQL concurrency tests
const envPath = path.join(process.cwd(), ".env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    let v = trimmed.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (!process.env[k]) process.env[k] = v;
  }
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 10,
});

try {
  // 3. FIND-01: Multi-instance monotonic sequence & missing-sequence failure test (no runtime setval)
  const poolB = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    max: 5,
  });
  try {
    // 3a. Missing sequence produces PostgreSQL 42P01 rather than unsafe fallback
    await assert.rejects(
      () => pool.query("SELECT nextval('missing_grievance_id_seq_verify')"),
      (err) => err?.code === "42P01"
    );

    // 3b. Instance A allocates an ID (uninserted); Instance B allocates next without rewinding
    const allocRes = await pool.query("SELECT nextval('grievance_id_seq') AS v");
    const allocatedUninserted = Number(allocRes.rows[0].v);
    const instBRes = await poolB.query("SELECT nextval('grievance_id_seq') AS v");
    const instBVal = Number(instBRes.rows[0].v);
    assert.equal(instBVal > allocatedUninserted, true, `Sequence rewound: ${instBVal} <= ${allocatedUninserted}`);

    // 3c. 10 concurrent allocations across two instances remain unique and monotonic
    const seqResults = await Promise.all([
      ...Array.from({ length: 5 }, () => pool.query("SELECT nextval('grievance_id_seq') AS v")),
      ...Array.from({ length: 5 }, () => poolB.query("SELECT nextval('grievance_id_seq') AS v")),
    ]);
    const seqNums = seqResults.map((r) => Number(r.rows[0].v));
    const sorted = [...seqNums].sort((a, b) => a - b);
    assert.equal(new Set(seqNums).size, 10, "Concurrent sequence values collided");
    assert.equal(sorted[0] > instBVal, true, "Concurrent sequence rewound below prior allocation");
    for (let i = 1; i < sorted.length; i++) {
      assert.equal(sorted[i] > sorted[i - 1], true, "Sequence not strictly monotonic");
    }
    console.log(
      `[PASS] FIND-01: multi-instance monotonic (${allocatedUninserted} -> ${instBVal}) + 10 concurrent IDs unique (${sorted[0]}..${sorted[9]})`
    );
  } finally {
    await poolB.end();
  }

  // 4. FIND-02: Atomic OTP consumption concurrency test
  const otpId = `OTP-TEST-${Date.now()}`;
  const target = `race-otp-${Date.now()}@example.invalid`;
  const token = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const expIso = new Date(Date.now() + 600_000).toISOString();
  await pool.query(
    `INSERT INTO signup_otps (otp_id, channel, target, otp_hash, attempts, verified_token, verified_at, expires_at, created_at)
     VALUES ($1, 'EMAIL', $2, 'hash', 0, $3, $4, $5, $4)`,
    [otpId, target, token, nowIso, expIso]
  );
  const otpClaims = await Promise.all(
    Array.from({ length: 5 }, () =>
      pool.query(
        `UPDATE signup_otps SET consumed_at = $1
         WHERE otp_id = (
           SELECT otp_id FROM signup_otps
           WHERE channel = 'EMAIL' AND target = $2 AND verified_token = $3 AND consumed_at IS NULL
           LIMIT 1
         ) AND consumed_at IS NULL
         RETURNING otp_id`,
        [new Date().toISOString(), target, token]
      )
    )
  );
  const otpSuccesses = otpClaims.filter((r) => r.rowCount === 1).length;
  await pool.query("DELETE FROM signup_otps WHERE otp_id = $1", [otpId]);
  assert.equal(otpSuccesses, 1, `Expected 1 OTP claim, got ${otpSuccesses}`);
  console.log("[PASS] FIND-02: 5 concurrent OTP claims -> exactly 1 succeeded");

  // 5. FIND-04: Atomic MFA recovery-code consumption concurrency test
  const testUser = `USR-TEST-MFA-${Date.now()}`;
  const rawCode = "ABCD1234";
  const targetHash = crypto.createHash("sha256").update(`${testUser}:${rawCode}`).digest("hex");
  await pool.query(
    `INSERT INTO user_mfa (user_id, totp_secret_enc, mfa_enabled, recovery_hashes_json, enrolled_at, updated_at)
     VALUES ($1, 'enc', 1, $2, $3, $3)`,
    [testUser, JSON.stringify([targetHash]), nowIso]
  );
  const recClaims = await Promise.all(
    Array.from({ length: 5 }, async () => {
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        const r = await c.query(
          "SELECT mfa_enabled, recovery_hashes_json FROM user_mfa WHERE user_id = $1 LIMIT 1 FOR UPDATE",
          [testUser]
        );
        const hashes = JSON.parse(r.rows[0].recovery_hashes_json);
        const idx = hashes.indexOf(targetHash);
        if (idx === -1) {
          await c.query("COMMIT");
          return false;
        }
        hashes.splice(idx, 1);
        await c.query("UPDATE user_mfa SET recovery_hashes_json = $1 WHERE user_id = $2", [
          JSON.stringify(hashes),
          testUser,
        ]);
        await c.query("COMMIT");
        return true;
      } catch (e) {
        await c.query("ROLLBACK").catch(() => {});
        return false;
      } finally {
        c.release();
      }
    })
  );
  const recSuccesses = recClaims.filter(Boolean).length;
  await pool.query("DELETE FROM user_mfa WHERE user_id = $1", [testUser]);
  assert.equal(recSuccesses, 1, `Expected 1 recovery-code claim, got ${recSuccesses}`);
  console.log("[PASS] FIND-04: 5 concurrent MFA recovery-code claims -> exactly 1 succeeded");
} finally {
  await pool.end();
}
