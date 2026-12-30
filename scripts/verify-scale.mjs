import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";

const BASE = process.env.SAMADHAN_BASE_URL || "http://127.0.0.1:3000";
const SCALE_COUNT = 10000;

function loadDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return null;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq > 0 && trimmed.slice(0, eq).trim() === "DATABASE_URL") {
      return trimmed.slice(eq + 1).trim();
    }
  }
  return null;
}

async function loginCookie(email, password, portalRole) {
  const res = await fetch(`${BASE}/api/session`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password, portalRole }),
  });
  assert(res.ok, `Login failed for ${email}: HTTP ${res.status}`);
  const setCookie = res.headers.get("set-cookie") || "";
  const m = /samadhan_session=([^;]+)/.exec(setCookie);
  assert(m, `Missing samadhan_session cookie for ${email}`);
  return `samadhan_session=${m[1]}`;
}

async function run() {
  const dbUrl = loadDatabaseUrl();
  assert(dbUrl, "DATABASE_URL is required in environment or .env.local");
  const isLocal = dbUrl.includes("localhost") || dbUrl.includes("127.0.0.1");
  const pool = new Pool({
    connectionString: dbUrl,
    ssl: isLocal ? undefined : { rejectUnauthorized: false },
  });

  const cats = [
    ["C001", "Roads and Infrastructure", "Potholes / damaged roads", "D001", 5, "HIGH"],
    ["C003", "Water Supply", "Pipeline leakage", "D002", 3, "HIGH"],
    ["C008", "Drainage and Flooding", "Blocked drainage", "D003", 2, "HIGH"],
    ["C009", "Street Lighting and Electricity", "Streetlight not working", "D005", 5, "MEDIUM"],
    ["C016", "Municipal Civic Services", "Public park / public space maintenance", "D008", 7, "LOW"],
  ];
  const talukas = ["Nanded", "Mudkhed", "Bhokar", "Kinwat", "Hadgaon"];
  const statuses = ["Submitted", "Under Operator Review", "In Progress", "Resolved"];
  const risks = ["LOW", "MEDIUM", "HIGH"];

  console.log(`Seeding ${SCALE_COUNT} synthetic scale-test complaints into PostgreSQL...`);
  const t0 = Date.now();
  const client = await pool.connect();
  try {
    await client.query("SET search_path TO public, extensions");
    await client.query("BEGIN");
    const chunkSize = 500;
    for (let start = 1; start <= SCALE_COUNT; start += chunkSize) {
      const end = Math.min(SCALE_COUNT, start + chunkSize - 1);
      const values = [];
      const placeholders = [];
      let p = 1;
      for (let i = start; i <= end; i++) {
        const cat = cats[i % cats.length];
        const taluka = talukas[i % talukas.length];
        const status = statuses[i % statuses.length];
        const risk = risks[i % risks.length];
        const citizenOwner = i % 10 === 0 ? "USR-CITIZEN-01" : `USR-SCALE-${i % 50}`;
        const id = `GRV-SCALE-${String(i).padStart(5, "0")}`;
        values.push(
          id,
          `Synthetic scale test complaint #${i} in ${taluka} (${cat[2]})`,
          cat[0],
          cat[1],
          cat[2],
          cat[3],
          taluka,
          `${taluka} Ward ${(i % 5) + 1}`,
          status,
          cat[5],
          cat[4],
          citizenOwner,
          risk
        );
        const cols = Array.from({ length: 13 }, () => `$${p++}`);
        placeholders.push(
          `(${cols[0]}, ${cols[1]}, 'en', ${cols[2]}, ${cols[3]}, ${cols[4]}, ${cols[5]}, ${cols[6]}, ${cols[7]}, '2026-12-10', NULL, ${cols[8]}, NULL, 'Not yet provided', ${cols[9]}, ${cols[10]}, 0, 0, 'NOT_RESOLVED', 0, 'SCALE_TEST_SYNTHETIC', NULL, 'Synthetic scale test record', 0.9, '[]', 'COMPLETE', '[]', 'Scale Citizen', NULL, ${cols[11]}, 0, ${cols[12]}, 0.5, 'HUMAN_REVIEW', '2026-12-10T10:00:00Z', '2026-12-10T10:00:00Z')`
        );
      }
      await client.query(
        `INSERT INTO grievances (
          grievance_id, complaint_text, language, category_id, category, subcategory,
          department_id, broad_location_taluka, broad_location_locality,
          submission_date, resolution_date, status, resolution_text, citizen_feedback,
          priority, sla_days, sensitive, identity_hiding, resolution_actor, ai_auto_closed,
          data_origin, incident_id, ai_summary, ai_confidence, policy_flags_json,
          completeness_status, missing_fields_json, citizen_name, citizen_contact, citizen_user_id,
          is_quarantined, sla_risk_level, sla_risk_score, routing_mode, created_at, updated_at
        ) VALUES ${placeholders.join(", ")}
        ON CONFLICT (grievance_id) DO NOTHING`,
        values
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  console.log(`Inserted ${SCALE_COUNT} rows in ${Date.now() - t0}ms`);

  try {
    const adminCookie = await loginCookie("admin@nanded.samadhansetu.in", "Admin#Nanded2026!", "ADMIN");
    const offCookie = await loginCookie("USR-OFF-D001", "Officer#D001#2026", "OFFICER");
    const citCookie = await loginCookie("aarav.citizen@nanded.samadhansetu.in", "Citizen#01#2026", "CITIZEN");

    // 1. Paginated & filtered staff queue at 10,000+ scale
    const qStart = Date.now();
    const qRes = await fetch(
      `${BASE}/api/grievances?page=20&pageSize=25&status=In%20Progress&slaRisk=HIGH&search=SCALE`,
      { headers: { cookie: adminCookie } }
    );
    assert(qRes.ok, `Staff queue failed: ${qRes.status}`);
    const qData = await qRes.json();
    const qMs = Date.now() - qStart;
    assert(qData.items.length === 25, `Expected 25 items on page 20, got ${qData.items.length}`);
    assert(qData.total >= 800, `Expected >= 800 matching rows, got ${qData.total}`);
    assert(
      qData.items.every((it) => it.status === "In Progress" && it.sla_risk_level === "HIGH"),
      "Filters were not enforced on paginated results"
    );
    console.log(`PASS: Admin paginated filtered queue (page 20, 25/page of ${qData.total} matches) in ${qMs}ms`);

    // 2. Role boundary preserved at scale (D001 Dept Officer only sees D001)
    const opRes = await fetch(`${BASE}/api/grievances?page=1&pageSize=25&search=SCALE`, {
      headers: { cookie: offCookie },
    });
    assert(opRes.ok, `Dept Officer queue failed: ${opRes.status}`);
    const opData = await opRes.json();
    assert(opData.items.length === 25, "Expected 25 items for D001 officer");
    assert(
      opData.items.every((it) => it.department_id === "D001"),
      "Role department boundary leaked another department at scale"
    );
    console.log(`PASS: Department Officer scope preserved across ${opData.total} D001 rows`);

    // 3. Paginated Citizen History at scale (USR-CITIZEN-01 owns 1000 scale rows)
    const myRes = await fetch(`${BASE}/api/grievances/my?page=2&pageSize=10`, {
      headers: { cookie: citCookie },
    });
    assert(myRes.ok, `Citizen history failed: ${myRes.status}`);
    const myData = await myRes.json();
    assert(myData.items.length === 10, `Expected 10 items, got ${myData.items.length}`);
    assert(myData.total >= 1000, `Expected >= 1000 citizen-owned rows, got ${myData.total}`);
    console.log(`PASS: Citizen paginated history (page 2, 10/page of ${myData.total}) verified`);

    // 4. Aggregate Admin Analytics at 10,000+ scale
    const aStart = Date.now();
    const aRes = await fetch(`${BASE}/api/admin/analytics`, {
      headers: { cookie: adminCookie },
    });
    assert(aRes.ok, `Admin analytics failed: ${aRes.status}`);
    const aData = await aRes.json();
    const aMs = Date.now() - aStart;
    assert(aData.byDept.length >= 20, `Expected >= 20 department aggregates, got ${aData.byDept.length}`);
    assert(aData.recentAudit.length <= 20, "Recent audit must be bounded");
    console.log(`PASS: Admin aggregate analytics over 10,800+ rows completed in ${aMs}ms`);
  } finally {
    const cleanClient = await pool.connect();
    try {
      await cleanClient.query("SET search_path TO public, extensions");
      const del = await cleanClient.query("DELETE FROM grievances WHERE data_origin = 'SCALE_TEST_SYNTHETIC'");
      console.log(`Cleaned up ${del.rowCount} SCALE_TEST_SYNTHETIC rows`);
    } finally {
      cleanClient.release();
      await pool.end();
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
