import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const { Pool } = pg;
const ROOT = process.cwd();
const envPath = path.join(ROOT, ".env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq === -1) continue;
    const k = t.slice(0, eq).trim();
    let v = t.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (!process.env[k]) process.env[k] = v;
  }
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

async function main() {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261230_extension03_task_dependencies_handoff.sql"),
    "utf8"
  );
  await pool.query(sql);
  // Clean up any leaked GRV-90001/GRV-90002 from earlier test run if present
  await pool.query("DELETE FROM public.grievances WHERE grievance_id IN ('GRV-90001', 'GRV-90002')");
  const rlCols = await pool.query(
    `SELECT column_name, data_type FROM information_schema.columns WHERE table_schema='public' AND table_name='rate_limits'`
  );
  console.log("rate_limits columns:", rlCols.rows);
  const check = await pool.query(
    `SELECT to_regclass('public.grievance_task_evidence')::text AS ev,
            to_regclass('public.task_loop_detection_rules')::text AS rules,
            (SELECT COUNT(*) FROM public.grievances) AS grievances_count`
  );
  console.log("Migration applied cleanly:", check.rows[0]);
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
