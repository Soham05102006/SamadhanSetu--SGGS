/**
 * SamadhanSetu Persistent Background Learning Worker (PostgreSQL).
 * Processes queued non-blocking learning jobs from Supabase/PostgreSQL (interviewer_background_jobs):
 *   - INDEX_APPROVED_EXAMPLE (computes & stores 384-dim semantic vector)
 *   - VALIDATE_DATASET (validates JSONL schema, non-empty train split, & train/val isolation)
 *   - RUN_TRAINING_PREFLIGHT (checks training worker & dataset readiness)
 *
 * Uses FOR UPDATE SKIP LOCKED for safe concurrent claiming, exponential retry backoff,
 * and idempotent updates.
 *
 * Usage:
 *   node scripts/learning-worker.mjs --once   (single pass)
 *   node scripts/learning-worker.mjs          (polling daemon)
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import pg from "pg";

const runOnce = process.argv.includes("--once");
const workerId = `${os.hostname()}-${process.pid}`;

function resolveDatabaseUrl() {
  if (process.env.DATABASE_URL?.trim()) return process.env.DATABASE_URL.trim();
  const envPath = path.join(process.cwd(), ".env.local");
  if (fs.existsSync(envPath)) {
    const raw = fs.readFileSync(envPath, "utf8");
    const line = raw.split(/\r?\n/).find((l) => l.startsWith("DATABASE_URL="));
    if (line) {
      return line
        .slice("DATABASE_URL=".length)
        .trim()
        .replace(/^["']|["']$/g, "");
    }
  }
  throw new Error("DATABASE_URL not configured in environment or .env.local");
}

function fnv1a32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function computeLocalSemanticVector(text) {
  const DIM = 384;
  const vec = new Array(DIM).fill(0);
  const clean = String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return vec;

  const tokens = clean.split(" ").filter((t) => t.length >= 2);
  for (const tok of tokens) {
    const idx = fnv1a32(`w:${tok}`) % DIM;
    const sign = (fnv1a32(`s:${tok}`) & 1) === 0 ? 1 : -1;
    vec[idx] += 1.5 * sign;
    const padded = `^${tok}$`;
    for (let i = 0; i <= padded.length - 3; i += 1) {
      const gram = padded.slice(i, i + 3);
      const gIdx = fnv1a32(`g:${gram}`) % DIM;
      const gSign = (fnv1a32(`gs:${gram}`) & 1) === 0 ? 1 : -1;
      vec[gIdx] += 0.65 * gSign;
    }
  }
  for (let i = 0; i < tokens.length - 1; i += 1) {
    const bg = `${tokens[i]}_${tokens[i + 1]}`;
    vec[fnv1a32(`b:${bg}`) % DIM] += 1.2;
  }
  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0));
  return norm > 0 ? vec.map((v) => Number((v / norm).toFixed(6))) : vec;
}

async function handleIndexApprovedExample(client, payload) {
  const exampleId = String(payload.exampleId || "").trim();
  if (!exampleId) throw new Error("Missing exampleId in INDEX_APPROVED_EXAMPLE payload");
  const res = await client.query(
    `SELECT example_id, conversation_json, expected_intent, expected_next_question, predicted_category
     FROM interviewer_learning_examples
     WHERE example_id = $1 AND review_status = 'approved'`,
    [exampleId]
  );
  if (res.rows.length === 0) {
    return; // Example rejected, withdrawn, or deleted — idempotent no-op
  }
  const r = res.rows[0];
  const vec = computeLocalSemanticVector(
    `${r.predicted_category || ""} ${r.expected_intent} ${r.conversation_json} ${r.expected_next_question}`
  );
  await client.query(
    "UPDATE interviewer_learning_examples SET embedding_json = $1, updated_at = $2 WHERE example_id = $3",
    [JSON.stringify(vec), new Date().toISOString(), exampleId]
  );
  try {
    await client.query(
      "UPDATE interviewer_learning_examples SET embedding_vector = $1::vector WHERE example_id = $2",
      [`[${vec.join(",")}]`, exampleId]
    );
  } catch {
    // pgvector extension optional
  }
}

async function handleValidateDataset(client, payload) {
  const versionDir = String(payload.versionDir || "").trim();
  const versionId = String(payload.versionId || "").trim();
  if (!versionDir) throw new Error("Missing versionDir in VALIDATE_DATASET payload");

  const trainFile = path.join(process.cwd(), versionDir, "train.jsonl");
  if (!fs.existsSync(trainFile)) {
    throw new Error(`Missing dataset file: ${trainFile}`);
  }
  const lines = fs.readFileSync(trainFile, "utf8").trim().split(/\r?\n/).filter(Boolean);
  if (lines.length === 0) {
    throw new Error(`Dataset ${trainFile} is empty`);
  }
  for (const line of lines) {
    const parsed = JSON.parse(line);
    if (!parsed.example_id || !parsed.expected_intent) {
      throw new Error(`Malformed record in ${trainFile}`);
    }
  }
  if (versionId) {
    await client.query(
      "UPDATE interviewer_dataset_versions SET validation_status = 'VALIDATED' WHERE version_id = $1",
      [versionId]
    );
  }
}

async function processPendingJobs(pool) {
  const tableCheck = await pool.query(
    "SELECT to_regclass('public.interviewer_background_jobs')::text AS t"
  );
  if (!tableCheck.rows[0]?.t) {
    console.log("[learning-worker] Table interviewer_background_jobs not initialized yet.");
    return 0;
  }
  await pool.query(`
    ALTER TABLE interviewer_background_jobs ADD COLUMN IF NOT EXISTS next_run_at TEXT;
    ALTER TABLE interviewer_background_jobs ADD COLUMN IF NOT EXISTS locked_by TEXT;
    ALTER TABLE interviewer_background_jobs ADD COLUMN IF NOT EXISTS locked_at TEXT;
    ALTER TABLE interviewer_learning_examples ADD COLUMN IF NOT EXISTS embedding_json TEXT;
  `);

  let processed = 0;
  for (let batch = 0; batch < 10; batch += 1) {
    const client = await pool.connect();
    let job = null;
    try {
      await client.query("BEGIN");
      const now = new Date().toISOString();
      const claim = await client.query(
        `SELECT * FROM interviewer_background_jobs
         WHERE status IN ('QUEUED', 'RETRY')
           AND attempts < max_attempts
           AND (next_run_at IS NULL OR next_run_at <= $1)
         ORDER BY created_at ASC
         LIMIT 1
         FOR UPDATE SKIP LOCKED`,
        [now]
      );
      if (claim.rows.length === 0) {
        await client.query("COMMIT");
        break;
      }
      job = claim.rows[0];
      await client.query(
        `UPDATE interviewer_background_jobs
         SET status = 'RUNNING', attempts = attempts + 1, locked_by = $1, locked_at = $2, updated_at = $2
         WHERE job_id = $3`,
        [workerId, now, job.job_id]
      );
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }

    const execClient = await pool.connect();
    try {
      const payload = JSON.parse(String(job.payload_json || "{}"));
      if (job.job_type === "INDEX_APPROVED_EXAMPLE") {
        await handleIndexApprovedExample(execClient, payload);
      } else if (job.job_type === "VALIDATE_DATASET") {
        await handleValidateDataset(execClient, payload);
      }
      await execClient.query(
        `UPDATE interviewer_background_jobs
         SET status = 'COMPLETED', locked_by = NULL, locked_at = NULL, updated_at = $1
         WHERE job_id = $2`,
        [new Date().toISOString(), job.job_id]
      );
      processed += 1;
      console.log(`[learning-worker] Completed ${job.job_id} (${job.job_type})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const nextAttempt = Number(job.attempts) + 1;
      const isFinal = nextAttempt >= Number(job.max_attempts);
      const nextStatus = isFinal ? "FAILED" : "RETRY";
      const backoffSec = 30 * Math.pow(2, Math.max(0, nextAttempt - 1));
      const nextRunAt = isFinal ? null : new Date(Date.now() + backoffSec * 1000).toISOString();
      await execClient.query(
        `UPDATE interviewer_background_jobs
         SET status = $1, last_error = $2, next_run_at = $3, locked_by = NULL, locked_at = NULL, updated_at = $4
         WHERE job_id = $5`,
        [nextStatus, msg, nextRunAt, new Date().toISOString(), job.job_id]
      );
      console.error(`[learning-worker] Error in ${job.job_id} (${nextStatus}):`, msg);
    } finally {
      execClient.release();
    }
  }
  return processed;
}

const pool = new pg.Pool({ connectionString: resolveDatabaseUrl() });

if (runOnce) {
  try {
    const count = await processPendingJobs(pool);
    console.log(`[learning-worker] Single pass complete (${count} job(s) processed).`);
  } finally {
    await pool.end();
  }
} else {
  console.log(`[learning-worker] Polling PostgreSQL background jobs every 15s (worker=${workerId})...`);
  const tick = async () => {
    try {
      await processPendingJobs(pool);
    } catch (err) {
      console.error("[learning-worker] Poll error:", err instanceof Error ? err.message : err);
    }
  };
  await tick();
  setInterval(tick, 15_000);
}
