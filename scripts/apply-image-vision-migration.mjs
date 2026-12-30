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

async function main() {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) throw new Error("DATABASE_URL is not configured.");
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261230_ai_image_detection.sql"),
    "utf8"
  );
  const pool = new Pool({
    connectionString: dbUrl,
    ssl: dbUrl.includes("localhost") || dbUrl.includes("127.0.0.1") ? false : { rejectUnauthorized: false },
  });
  pool.on("error", (err) => console.warn("[migration pool]", err.message));
  try {
    await pool.query("BEGIN");
    await pool.query(sql);
    await pool.query("COMMIT");
    const check = await pool.query(
      `SELECT
        to_regclass('public.complaint_images') AS complaint_images,
        to_regclass('public.image_detections') AS image_detections,
        to_regclass('public.image_audit_logs') AS image_audit_logs`
    );
    console.log("Applied AI Image Detection migration:", check.rows[0]);
  } catch (err) {
    await pool.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
