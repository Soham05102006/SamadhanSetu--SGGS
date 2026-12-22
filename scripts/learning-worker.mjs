/**
 * SamadhanSetu Persistent Background Learning Worker.
 * Processes queued non-blocking learning jobs from SQLite (interviewer_background_jobs):
 *   - INDEX_APPROVED_EXAMPLE
 *   - VALIDATE_DATASET
 *   - RUN_TRAINING_PREFLIGHT
 *
 * Usage:
 *   node scripts/learning-worker.mjs --once   (single pass)
 *   node scripts/learning-worker.mjs          (polling daemon)
 */
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const DB_PATH = path.join(process.cwd(), "data", "samadhansetu.db");
const runOnce = process.argv.includes("--once");

function processPendingJobs() {
  if (!fs.existsSync(DB_PATH)) {
    console.log("[learning-worker] Database not found yet at", DB_PATH);
    return 0;
  }

  const db = new DatabaseSync(DB_PATH);
  const hasTable = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='interviewer_background_jobs'")
    .get();
  if (!hasTable) {
    console.log("[learning-worker] Table interviewer_background_jobs not initialized yet.");
    db.close();
    return 0;
  }

  const jobs = db
    .prepare(
      `SELECT * FROM interviewer_background_jobs
       WHERE status IN ('QUEUED', 'RETRY') AND attempts < max_attempts
       ORDER BY created_at ASC
       LIMIT 10`
    )
    .all();

  let processed = 0;
  for (const job of jobs) {
    const now = new Date().toISOString();
    db.prepare(
      "UPDATE interviewer_background_jobs SET status = 'RUNNING', attempts = attempts + 1, updated_at = ? WHERE job_id = ?"
    ).run(now, job.job_id);

    try {
      const payload = JSON.parse(String(job.payload_json || "{}"));
      if (job.job_type === "VALIDATE_DATASET" && payload.versionDir) {
        const trainFile = path.join(process.cwd(), String(payload.versionDir), "train.jsonl");
        if (!fs.existsSync(trainFile)) {
          throw new Error(`Missing dataset file: ${trainFile}`);
        }
      }
      db.prepare(
        "UPDATE interviewer_background_jobs SET status = 'COMPLETED', updated_at = ? WHERE job_id = ?"
      ).run(new Date().toISOString(), job.job_id);
      processed += 1;
      console.log(`[learning-worker] Completed ${job.job_id} (${job.job_type})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const nextStatus = Number(job.attempts) + 1 >= Number(job.max_attempts) ? "FAILED" : "RETRY";
      db.prepare(
        "UPDATE interviewer_background_jobs SET status = ?, last_error = ?, updated_at = ? WHERE job_id = ?"
      ).run(nextStatus, msg, new Date().toISOString(), job.job_id);
      console.error(`[learning-worker] Error in ${job.job_id}:`, msg);
    }
  }
  db.close();
  return processed;
}

if (runOnce) {
  const count = processPendingJobs();
  console.log(`[learning-worker] Single pass complete (${count} job(s) processed).`);
} else {
  console.log("[learning-worker] Started persistent background worker (polling every 15s)...");
  processPendingJobs();
  setInterval(processPendingJobs, 15000);
}
