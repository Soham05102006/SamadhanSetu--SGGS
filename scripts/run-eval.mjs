import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const BASE_URL = process.env.SAMADHAN_BASE_URL || "http://127.0.0.1:3000";
const DB_PATH = path.join(process.cwd(), "data", "samadhansetu.db");

function snapshotTableCounts() {
  if (!fs.existsSync(DB_PATH)) return null;
  const db = new DatabaseSync(DB_PATH);
  try {
    const g = db.prepare("SELECT COUNT(*) AS cnt FROM grievances").get();
    const w = db.prepare("SELECT COUNT(*) AS cnt FROM mock_work_orders").get();
    const n = db.prepare("SELECT COUNT(*) AS cnt FROM mock_notifications").get();
    return {
      grievances: Number(g.cnt),
      workOrders: Number(w.cnt),
      notifications: Number(n.cnt),
    };
  } finally {
    db.close();
  }
}

async function run() {
  const before = snapshotTableCounts();

  const res = await fetch(`${BASE_URL}/api/admin/eval`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-samadhan-session": JSON.stringify({ userId: "USR-ADMIN-01" }),
    },
  });

  const payload = await res.json();
  if (!res.ok || !payload.report) {
    console.error(`Evaluation API failed with HTTP ${res.status}:`, payload);
    process.exit(1);
  }

  const after = snapshotTableCounts();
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
