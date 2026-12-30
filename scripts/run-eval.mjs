import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";

const BASE_URL = process.env.SAMADHAN_BASE_URL || "http://127.0.0.1:3000";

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

async function snapshotTableCounts() {
  const dbUrl = loadDatabaseUrl();
  if (!dbUrl) return null;
  const pool = new Pool({ connectionString: dbUrl, ssl: { rejectUnauthorized: false }, max: 1 });
  try {
    const { rows } = await pool.query(`
      SELECT
        (SELECT COUNT(*)::int FROM grievances) AS grievances,
        (SELECT COUNT(*)::int FROM mock_work_orders) AS work_orders,
        (SELECT COUNT(*)::int FROM mock_notifications) AS notifications
    `);
    const r = rows[0];
    return {
      grievances: Number(r.grievances),
      workOrders: Number(r.work_orders),
      notifications: Number(r.notifications),
    };
  } catch {
    return null;
  } finally {
    await pool.end();
  }
}

async function loginAdminCookie() {
  const email = process.env.EVAL_ADMIN_EMAIL || "admin@nanded.samadhansetu.in";
  const password = process.env.EVAL_ADMIN_PASSWORD || "Admin#Nanded2026!";
  const res = await fetch(`${BASE_URL}/api/session`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password, portalRole: "ADMIN" }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Admin login failed (${res.status}): ${err}`);
  }
  const setCookie = res.headers.get("set-cookie") || "";
  const match = /samadhan_session=([^;]+)/.exec(setCookie);
  if (!match) {
    throw new Error("Admin login succeeded but did not return samadhan_session cookie.");
  }
  return `samadhan_session=${match[1]}`;
}

async function run() {
  const before = await snapshotTableCounts();
  const adminCookie = await loginAdminCookie();

  const res = await fetch(`${BASE_URL}/api/admin/eval`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: adminCookie,
    },
  });

  const payload = await res.json();
  if (!res.ok || !payload.report) {
    console.error(`Evaluation API failed with HTTP ${res.status}:`, payload);
    process.exit(1);
  }

  const after = await snapshotTableCounts();
  if (before && after) {
    if (
      before.grievances !== after.grievances ||
      before.workOrders !== after.workOrders ||
      before.notifications !== after.notifications
    ) {
      console.error("SAFETY VIOLATION: Evaluation mutated database tables!", { before, after });
      process.exit(1);
    }
  }

  const report = payload.report;
  console.log(`\n=== ${report.suiteName} (v${report.fixtureVersion}) ===`);
  console.log(`Notice: ${report.disclaimer}`);
  console.log(`Run at: ${report.lastRunAt}\n`);

  for (const c of report.cases) {
    const badge = c.passed ? "PASS" : "FAIL";
    console.log(
      `[${badge}] ${c.id} (${c.language} | ${c.scenarioType}) -> ${c.actualSummary} [${c.traceId}]`
    );
    if (!c.passed) {
      for (const f of c.failures) {
        console.log(`       - ${f}`);
      }
    }
  }

  console.log("\n--- Per-Language Summary (Synthetic Fixtures Only) ---");
  for (const lang of ["en", "hi", "mr"]) {
    const s = report.byLanguage[lang];
    console.log(`${lang}: ${s.passed}/${s.total} passed (${s.failed} failed)`);
  }

  const m = report.metrics;
  console.log("\n--- Quality & Safety Metrics (Synthetic Fixtures Only) ---");
  console.log(`Category Accuracy: ${m.categoryAccuracyPct}%`);
  console.log(`Completeness Detection: ${m.completenessAccuracyPct}%`);
  console.log(`Human-Review Routing Accuracy: ${m.humanReviewRoutingAccuracyPct}%`);
  console.log(`Spam False Positives: ${m.spamFalsePositives}`);
  console.log(
    `Incident Grouping Precision: ${m.incidentGroupPrecisionPct}% (False Positives: ${m.incidentFalsePositives})`
  );
  console.log(
    `Outcomes: incomplete=${m.outcomeCounts.incomplete}, humanReview=${m.outcomeCounts.humanReview}, spam=${m.outcomeCounts.suspectedSpam}, autoEligible=${m.outcomeCounts.autoEligible}`
  );
  console.log(`Policy Violations: ${m.policyViolationCount}`);
  console.log(`Total: ${report.passedCount}/${report.totalCases} passed, ${report.failedCount} failed.`);

  if (report.failedCount > 0 || m.policyViolationCount > 0) {
    process.exitCode = 1;
  }
}

run().catch((err) => {
  console.error("Evaluation runner error:", err);
  process.exit(1);
});
