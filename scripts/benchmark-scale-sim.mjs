/**
 * Isolated 10,000 & 100,000-row synthetic scale benchmark (in-memory SQLite :memory:).
 * Never touches the live Supabase PostgreSQL database or local data/samadhansetu.db.
 */
import { DatabaseSync } from "node:sqlite";

function percentile(sorted, p) {
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function runScaleTest(rowCount) {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE departments (
      department_id TEXT PRIMARY KEY,
      department_name TEXT NOT NULL
    );
    CREATE TABLE grievances (
      grievance_id TEXT PRIMARY KEY,
      department_id TEXT NOT NULL,
      category_id TEXT NOT NULL,
      status TEXT NOT NULL,
      priority TEXT NOT NULL,
      sla_days INTEGER NOT NULL,
      sla_risk_level TEXT NOT NULL,
      is_quarantined INTEGER NOT NULL DEFAULT 0,
      submission_date TEXT NOT NULL,
      broad_location_taluka TEXT NOT NULL
    );
    CREATE INDEX idx_grievances_queue_scope
      ON grievances(is_quarantined, department_id, status, submission_date);
    CREATE INDEX idx_grievances_admin_queue
      ON grievances(is_quarantined, status, priority, submission_date DESC);
    CREATE INDEX idx_grievances_quar_sub_id
      ON grievances(is_quarantined, submission_date DESC, grievance_id DESC);
  `);

  const depts = Array.from({ length: 20 }, (_, i) => `D${String(i + 1).padStart(3, "0")}`);
  const insDept = db.prepare("INSERT INTO departments (department_id, department_name) VALUES (?, ?)");
  for (const d of depts) insDept.run(d, `Department ${d}`);

  const statuses = ["Submitted", "Under Operator Review", "In Progress", "Resolved", "Closed"];
  const priorities = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];
  const talukas = ["Nanded", "Kinwat", "Mudkhed", "Bhokar", "Degloor", "Biloli"];

  const tSeed0 = performance.now();
  db.exec("BEGIN");
  const insGrv = db.prepare(`
    INSERT INTO grievances (
      grievance_id, department_id, category_id, status, priority,
      sla_days, sla_risk_level, is_quarantined, submission_date, broad_location_taluka
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
  `);
  for (let i = 0; i < rowCount; i++) {
    const day = String((i % 28) + 1).padStart(2, "0");
    const month = String((i % 12) + 1).padStart(2, "0");
    insGrv.run(
      `GRV-${String(i + 1).padStart(6, "0")}`,
      depts[i % depts.length],
      `C${String((i % 30) + 1).padStart(3, "0")}`,
      statuses[i % statuses.length],
      priorities[i % priorities.length],
      (i % 7) + 1,
      i % 5 === 0 ? "HIGH" : "LOW",
      `2026-${month}-${day}`,
      talukas[i % talukas.length]
    );
  }
  db.exec("COMMIT");
  const seedMs = Math.round(performance.now() - tSeed0);

  const listStmt = db.prepare(`
    SELECT g.grievance_id, g.department_id, d.department_name, g.status, g.priority, g.submission_date
    FROM grievances g
    LEFT JOIN departments d ON g.department_id = d.department_id
    WHERE g.is_quarantined = 0 AND g.department_id = ? AND g.status = ?
    ORDER BY g.submission_date DESC, g.grievance_id DESC
    LIMIT 20 OFFSET 0
  `);
  const countStmt = db.prepare(`
    SELECT COUNT(*) AS total
    FROM grievances g
    WHERE g.is_quarantined = 0 AND g.department_id = ? AND g.status = ?
  `);

  const listTimes = [];
  const countTimes = [];
  for (let i = 0; i < 50; i++) {
    const d = depts[i % depts.length];
    const st = statuses[i % statuses.length];
    const t0 = performance.now();
    listStmt.all(d, st);
    listTimes.push(performance.now() - t0);

    const t1 = performance.now();
    countStmt.get(d, st);
    countTimes.push(performance.now() - t1);
  }

  listTimes.sort((a, b) => a - b);
  countTimes.sort((a, b) => a - b);
  db.close();

  return {
    rowCount,
    seedMs,
    listP50Ms: Number(percentile(listTimes, 50).toFixed(2)),
    listP95Ms: Number(percentile(listTimes, 95).toFixed(2)),
    countP50Ms: Number(percentile(countTimes, 50).toFixed(2)),
    countP95Ms: Number(percentile(countTimes, 95).toFixed(2)),
  };
}

console.log(JSON.stringify(runScaleTest(10_000)));
console.log(JSON.stringify(runScaleTest(100_000)));
