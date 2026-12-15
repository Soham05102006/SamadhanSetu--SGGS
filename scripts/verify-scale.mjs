import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";

const BASE = "http://127.0.0.1:3000";
const DB_PATH = path.join(process.cwd(), "data", "samadhansetu.db");
const SCALE_COUNT = 10000;

async function run() {
  const db = new DatabaseSync(DB_PATH);
  const depts = ["D001", "D002", "D003", "D005", "D008"];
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

  console.log(`Seeding ${SCALE_COUNT} synthetic scale-test complaints...`);
  const t0 = Date.now();
  db.exec("BEGIN TRANSACTION");
  try {
    const ins = db.prepare(`
      INSERT OR REPLACE INTO grievances (
        grievance_id, complaint_text, language, category_id, category, subcategory,
        department_id, broad_location_taluka, broad_location_locality,
        submission_date, resolution_date, status, resolution_text, citizen_feedback,
        priority, sla_days, sensitive, identity_hiding, resolution_actor, ai_auto_closed,
        data_origin, incident_id, ai_summary, ai_confidence, policy_flags_json,
        completeness_status, missing_fields_json, citizen_name, citizen_contact, citizen_user_id,
        is_quarantined, sla_risk_level, sla_risk_score, routing_mode, created_at, updated_at
      ) VALUES (?, ?, 'en', ?, ?, ?, ?, ?, ?, '2026-12-10', NULL, ?, NULL, 'Not yet provided', ?, ?, 0, 0, 'NOT_RESOLVED', 0, 'SCALE_TEST_SYNTHETIC', NULL, 'Synthetic scale test record', 0.9, '[]', 'COMPLETE', '[]', 'Scale Citizen', NULL, ?, 0, ?, 0.5, 'HUMAN_REVIEW', '2026-12-10T10:00:00Z', '2026-12-10T10:00:00Z')
    `);

    for (let i = 1; i <= SCALE_COUNT; i++) {
      const cat = cats[i % cats.length];
      const taluka = talukas[i % talukas.length];
      const status = statuses[i % statuses.length];
      const risk = risks[i % risks.length];
      const citizenOwner = i % 10 === 0 ? "USR-CITIZEN-01" : `USR-SCALE-${i % 50}`;
      const id = `GRV-SCALE-${String(i).padStart(5, "0")}`;
      ins.run(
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
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  console.log(`Inserted ${SCALE_COUNT} rows in ${Date.now() - t0}ms`);

  try {
    const adminHeader = JSON.stringify({ userId: "USR-ADMIN-01" });
    const opHeader = JSON.stringify({ userId: "USR-OP-D001" });

    // 1. Paginated & filtered staff queue at 10,000+ scale
    const qStart = Date.now();
    const qRes = await fetch(
      `${BASE}/api/grievances?page=20&pageSize=25&status=In%20Progress&slaRisk=HIGH&search=SCALE`,
      { headers: { "x-samadhan-session": adminHeader } }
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
      headers: { "x-samadhan-session": JSON.stringify({ userId: "USR-OFF-D001" }) },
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
    const myRes = await fetch(`${BASE}/api/grievances/my?page=2&pageSize=10`);
    assert(myRes.ok, `Citizen history failed: ${myRes.status}`);
    const myData = await myRes.json();
    assert(myData.items.length === 10, `Expected 10 items, got ${myData.items.length}`);
    assert(myData.total >= 1000, `Expected >= 1000 citizen-owned rows, got ${myData.total}`);
    console.log(`PASS: Citizen paginated history (page 2, 10/page of ${myData.total}) verified`);

    // 4. Aggregate Admin Analytics at 10,000+ scale
    const aStart = Date.now();
    const aRes = await fetch(`${BASE}/api/admin/analytics`, {
      headers: { "x-samadhan-session": adminHeader },
    });
    assert(aRes.ok, `Admin analytics failed: ${aRes.status}`);
    const aData = await aRes.json();
    const aMs = Date.now() - aStart;
    assert(aData.byDept.length === 20, "Expected 20 department aggregates");
    assert(aData.recentAudit.length <= 20, "Recent audit must be bounded");
    console.log(`PASS: Admin aggregate analytics over 10,800+ rows completed in ${aMs}ms`);
  } finally {
    const del = db.prepare("DELETE FROM grievances WHERE data_origin = 'SCALE_TEST_SYNTHETIC'").run();
    console.log(`Cleaned up ${del.changes} SCALE_TEST_SYNTHETIC rows`);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

