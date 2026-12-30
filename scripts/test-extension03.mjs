import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const pg = require("pg");
const { Pool } = pg;

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, "src");

// Load .env.local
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

function loadTsModule(filePath) {
  const candidates = [filePath, `${filePath}.ts`, `${filePath}.tsx`, path.join(filePath, "index.ts")];
  const resolved = candidates.find((c) => fs.existsSync(c) && fs.statSync(c).isFile());
  if (!resolved) throw new Error(`Module not found: ${filePath}`);
  const key = path.resolve(resolved);
  if (loadTsModule.cache.has(key)) return loadTsModule.cache.get(key).exports;

  const mod = { exports: {} };
  loadTsModule.cache.set(key, mod);
  const source = fs.readFileSync(key, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  const localRequire = (spec) => {
    if (spec.startsWith("@/")) return loadTsModule(path.join(SRC_DIR, spec.slice(2)));
    if (spec.startsWith("./") || spec.startsWith("../")) return loadTsModule(path.resolve(path.dirname(key), spec));
    return require(spec);
  };
  const fn = new Function("exports", "require", "module", "__filename", "__dirname", outputText);
  fn(mod.exports, localRequire, mod, key, path.dirname(key));
  return mod.exports;
}
loadTsModule.cache = new Map();

async function main() {
  const dbUrl = process.env.DATABASE_URL;
  assert.ok(dbUrl, "DATABASE_URL must be configured");

  // Run against an isolated schema on Postgres so existing data is untouched
  const schemaName = `ext03_test_${Date.now()}`;
  const adminPool = new Pool({
    connectionString: dbUrl,
    ssl: dbUrl.includes("localhost") || dbUrl.includes("127.0.0.1") ? false : { rejectUnauthorized: false },
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
  });
  adminPool.on("error", (err) => {
    console.warn("[ext03 adminPool] idle client error:", err.message);
  });

  await adminPool.query(`CREATE SCHEMA ${schemaName}`);

  // Override pg Pool options via env-scoped search_path hook before loading db.ts
  const origQuery = pg.Pool.prototype.query;
  const origConnect = pg.Pool.prototype.connect;
  pg.Pool.prototype.connect = async function (...args) {
    const client = await origConnect.apply(this, args);
    if (!client._ext03ErrHook) {
      client._ext03ErrHook = true;
      client.on("error", (err) => {
        console.warn("[ext03 client] socket error:", err.message);
      });
    }
    const origClientQuery = client.query.bind(client);
    client.query = async (text, values) => {
      const res = await origClientQuery(text, values);
      if (typeof text === "string" && /^\s*BEGIN\b/i.test(text)) {
        await origClientQuery(`SET LOCAL search_path TO ${schemaName}`);
      }
      return res;
    };
    await origClientQuery(`SET search_path TO ${schemaName}`);
    return client;
  };
  pg.Pool.prototype.query = async function (text, values) {
    const client = await origConnect.call(this);
    try {
      if (typeof text === "string" && /CREATE\s+EXTENSION/i.test(text)) {
        await client.query(`SET search_path TO ${schemaName}`);
        return await client.query(text, values);
      }
      await client.query("BEGIN");
      await client.query(`SET LOCAL search_path TO ${schemaName}`);
      const res = await client.query(text, values);
      await client.query("COMMIT");
      return res;
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  };

  try {
    // Load schema & services inside isolated schema
    const dbMod = loadTsModule(path.join(SRC_DIR, "lib/db.ts"));
    const taskSvc = loadTsModule(path.join(SRC_DIR, "lib/task-dependency-service.ts"));
    const fieldSvc = loadTsModule(path.join(SRC_DIR, "lib/field-staff-service.ts"));
    const grvSvc = loadTsModule(path.join(SRC_DIR, "lib/grievance-service.ts"));

    const db = await dbMod.getDb();

    // Ensure Extension 03 SQL migration file parses & applies cleanly on top of base tables
    const migrationSql = fs.readFileSync(
      path.join(ROOT, "supabase/migrations/20261230_extension03_task_dependencies_handoff.sql"),
      "utf8"
    );
    await db.exec(migrationSql);

    // Ensure we have active staff & officers for D001, D002, D005, D020
    const staffD002 = await db.get(
      `SELECT u.user_id, u.full_name FROM users u
       JOIN staff_assignments sa ON sa.user_id = u.user_id
       WHERE sa.department_id = 'D002' AND u.role = 'DEPT_STAFF' AND u.is_active = 1 LIMIT 1`
    );
    const staffD001 = await db.get(
      `SELECT u.user_id, u.full_name FROM users u
       JOIN staff_assignments sa ON sa.user_id = u.user_id
       WHERE sa.department_id = 'D001' AND u.role = 'DEPT_STAFF' AND u.is_active = 1 LIMIT 1`
    );
    assert.ok(staffD002?.user_id, "Seeded D002 DEPT_STAFF required");
    assert.ok(staffD001?.user_id, "Seeded D001 DEPT_STAFF required");

    const adminSession = {
      userId: "USR-ADMIN-01",
      isAuthenticated: true,
      role: "ADMIN",
      actorName: "System Admin (Test)",
      departmentIds: [],
      categoryIds: [],
    };
    const d002Officer = {
      userId: "USR-OFF-D002",
      isAuthenticated: true,
      role: "DEPT_OFFICER",
      actorName: "Water Supply Officer (Test)",
      departmentId: "D002",
      departmentIds: ["D002"],
      categoryIds: [],
    };
    const d005Officer = {
      userId: "USR-OFF-D005",
      isAuthenticated: true,
      role: "DEPT_OFFICER",
      actorName: "Electricity Officer (Test)",
      departmentId: "D005",
      departmentIds: ["D005"],
      categoryIds: [],
    };
    const d001Officer = {
      userId: "USR-OFF-D001",
      isAuthenticated: true,
      role: "DEPT_OFFICER",
      actorName: "PWD Road Officer (Test)",
      departmentId: "D001",
      departmentIds: ["D001"],
      categoryIds: [],
    };
    const d002Staff = {
      userId: staffD002.user_id,
      isAuthenticated: true,
      role: "DEPT_STAFF",
      actorName: staffD002.full_name,
      departmentId: "D002",
      departmentIds: ["D002"],
      categoryIds: [],
    };
    const d001Staff = {
      userId: staffD001.user_id,
      isAuthenticated: true,
      role: "DEPT_STAFF",
      actorName: staffD001.full_name,
      departmentId: "D001",
      departmentIds: ["D001"],
      categoryIds: [],
    };
    const citizenOwner = {
      userId: "USR-CITIZEN-01",
      isAuthenticated: true,
      role: "CITIZEN",
      actorName: "Aarav Citizen (Test)",
      departmentIds: [],
      categoryIds: [],
    };
    const seniorOfficer = {
      userId: "USR-CAT-INFRA",
      isAuthenticated: true,
      role: "CATEGORY_OFFICER",
      actorName: "Senior Infra Officer (Test)",
      departmentIds: [],
      categoryIds: ["C001", "C002", "C003", "C004", "C005", "C008"],
    };

    // Insert a realistic test grievance matching the required demonstration scenario
    const testGrievanceId = "GRV-90001";
    const nowIso = new Date().toISOString();
    await db.run(
      `INSERT INTO grievances (
         grievance_id, complaint_text, language, category_id, category, subcategory,
         department_id, broad_location_taluka, broad_location_locality,
         submission_date, status, priority, sla_days, sensitive, identity_hiding,
         resolution_actor, ai_auto_closed, data_origin, ai_summary, ai_confidence,
         completeness_status, citizen_user_id, citizen_name, citizen_contact,
         is_quarantined, created_at, updated_at
       ) VALUES (?, ?, 'en', 'C003', 'Water Supply', 'Pipeline leakage', 'D002', 'Nanded', 'Vazirabad',
                 ?, 'In Progress', 'HIGH', 3, 0, 0, 'NOT_RESOLVED', 0, 'SYNTHETIC_TEST',
                 'Burst pipeline affecting road and streetlight', 0.94, 'COMPLETE',
                 'USR-CITIZEN-01', 'Aarav Citizen', '9000000001', 0, ?, ?)`,
      testGrievanceId,
      "Heavy water pipeline leakage has damaged a public road and streetlight in Nanded.",
      nowIso.slice(0, 10),
      nowIso,
      nowIso
    );

    // TEST CASE 1: Parallel Execution (Task A & Task B AVAILABLE simultaneously)
    const demoRes = await taskSvc.seedE3DemoScenario(adminSession, testGrievanceId, "BURST_PIPE");
    assert.equal(demoRes.ok, true, "Burst-pipe scenario creation failed");
    const ov1 = await taskSvc.getGrievanceWorkflowOverview(adminSession, testGrievanceId);
    assert.equal(ov1.ok, true);
    const taskA = ov1.tasks.find((t) => t.task_code === "TASK-A");
    const taskB = ov1.tasks.find((t) => t.task_code === "TASK-B");
    const taskC = ov1.tasks.find((t) => t.task_code === "TASK-C");
    assert.equal(taskA.status, "AVAILABLE");
    assert.equal(taskB.status, "AVAILABLE");
    assert.equal(taskC.status, "BLOCKED");
    console.log("[PASS] Test Case 1: Parallel Execution (TASK-A & TASK-B AVAILABLE simultaneously)");

    // TEST CASE 2: Dependency Blocking (cannot start/assign/complete BLOCKED TASK-C)
    const startBlocked = await taskSvc.updateGrievanceTaskProgress(d001Officer, taskC.task_id, { action: "START" });
    assert.equal(startBlocked.ok, false);
    assert.equal(startBlocked.httpStatus, 409);
    const assignBlocked = await taskSvc.assignLinkedTaskToStaff(d001Officer, taskC.task_id, {
      assignedStaffUserId: d001Staff.userId,
    });
    assert.equal(assignBlocked.ok, false);
    assert.equal(assignBlocked.httpStatus, 409);
    console.log("[PASS] Test Case 2: Dependency Blocking (TASK-C cannot be started or assigned while BLOCKED)");

    // TEST CASE 3: Automatic Unlocking ONLY after Officer Approval (COMPLETED)
    const assignA = await taskSvc.assignLinkedTaskToStaff(d002Officer, taskA.task_id, {
      assignedStaffUserId: d002Staff.userId,
    });
    assert.equal(assignA.ok, true);
    const startA = await taskSvc.updateGrievanceTaskProgress(d002Staff, taskA.task_id, {
      action: "START",
      progressNote: "Excavating burst pipe",
    });
    assert.equal(startA.ok, true);
    assert.equal(startA.status, "IN_PROGRESS");

    const submitA = await taskSvc.uploadGrievanceTaskEvidence(d002Staff, taskA.task_id, {
      workPerformed: "Replaced ruptured 150mm CI main joint",
      completionRemarks: "Pressure test passed with zero leaks",
      submitForApproval: true,
      files: [],
    });
    assert.equal(submitA.ok, true);
    assert.equal(submitA.status, "SUBMITTED_FOR_APPROVAL");

    // Staff must NOT be able to approve their own task
    const staffSelfApprove = await taskSvc.updateGrievanceTaskProgress(d002Staff, taskA.task_id, {
      action: "APPROVE_COMPLETION",
    });
    assert.equal(staffSelfApprove.ok, false);
    assert.equal(staffSelfApprove.httpStatus, 403);

    // Before officer approval, TASK-C must STILL be BLOCKED!
    const ovBeforeApprove = await taskSvc.getGrievanceWorkflowOverview(adminSession, testGrievanceId);
    assert.equal(ovBeforeApprove.tasks.find((t) => t.task_id === taskC.task_id).status, "BLOCKED");

    // Now Departmental Officer approves Task A -> Task C automatically unlocks!
    const approveA = await taskSvc.updateGrievanceTaskProgress(d002Officer, taskA.task_id, {
      action: "APPROVE_COMPLETION",
      completionRemarks: "Verified pipeline repair",
    });
    assert.equal(approveA.ok, true);
    assert.equal(approveA.status, "COMPLETED");
    assert.equal(approveA.unlockedTasks.length, 1);
    assert.equal(approveA.unlockedTasks[0].task_id, taskC.task_id);

    const ovAfterApprove = await taskSvc.getGrievanceWorkflowOverview(adminSession, testGrievanceId);
    assert.equal(ovAfterApprove.tasks.find((t) => t.task_id === taskC.task_id).status, "AVAILABLE");
    console.log("[PASS] Test Case 3: Automatic Unlocking (TASK-C unlocked to AVAILABLE only after officer approval of TASK-A)");

    // TEST CASE 4: Multiple Dependencies (Task D depends on both Task A [COMPLETED] and Task B [incomplete])
    const taskDRes = await taskSvc.createLinkedGrievanceTask(adminSession, testGrievanceId, {
      taskCode: "TASK-D",
      departmentId: "D001",
      title: "Final joint safety inspection",
      description: "Inspect road & streetlight post-repair together",
      dependsOnTaskIds: [taskA.task_id, taskB.task_id],
    });
    assert.equal(taskDRes.ok, true);
    assert.equal(taskDRes.status, "BLOCKED", "TASK-D must start BLOCKED while TASK-B is incomplete");

    // Return Task B for correction -> TASK-D must stay BLOCKED
    await taskSvc.updateGrievanceTaskProgress(d005Officer, taskB.task_id, { action: "START" });
    await taskSvc.updateGrievanceTaskProgress(d005Officer, taskB.task_id, {
      action: "RETURN_FOR_CORRECTION",
      reason: "Earthing resistance reading missing",
    });
    const ovDuringReturn = await taskSvc.getGrievanceWorkflowOverview(adminSession, testGrievanceId);
    assert.equal(ovDuringReturn.tasks.find((t) => t.task_id === taskDRes.taskId).status, "BLOCKED");

    // Complete & approve Task B -> now Task D unlocks!
    const approveB = await taskSvc.updateGrievanceTaskProgress(d005Officer, taskB.task_id, {
      action: "APPROVE_COMPLETION",
      completionRemarks: "Streetlight & earthing restored",
    });
    assert.equal(approveB.ok, true);
    assert.ok(approveB.unlockedTasks.some((u) => u.task_id === taskDRes.taskId));
    console.log("[PASS] Test Case 4: Multiple Dependencies (TASK-D stayed BLOCKED until BOTH TASK-A and TASK-B approved)");

    // TEST CASE 5: Circular Dependency Prevention
    const circSelf = await taskSvc.addTaskDependency(adminSession, taskC.task_id, {
      dependsOnTaskId: taskC.task_id,
    });
    assert.equal(circSelf.ok, false);
    assert.equal(circSelf.httpStatus, 400);

    // TASK-C depends on TASK-A; attempting TASK-A depends on TASK-C must be rejected as circular!
    const circPair = await taskSvc.addTaskDependency(adminSession, taskA.task_id, {
      dependsOnTaskId: taskC.task_id,
    });
    assert.equal(circPair.ok, false);
    assert.equal(circPair.httpStatus, 400);
    console.log("[PASS] Test Case 5: Circular Dependency rejected");

    // TEST CASE 6: Transfer Loop Detection (A -> B -> A unchanged vs legitimate transfer)
    const loopTask = await taskSvc.createLinkedGrievanceTask(adminSession, testGrievanceId, {
      taskCode: "TASK-LOOP",
      departmentId: "D002",
      title: "Boundary storm-water valve check",
      description: "Verify ownership of cross-road storm valve",
      isRequired: false,
    });
    assert.equal(loopTask.ok, true);

    const hop1 = await taskSvc.transferGrievanceTask(d002Officer, loopTask.taskId, {
      toDepartmentId: "D001",
      reason: "Valve lies under PWD road kerb",
    });
    assert.equal(hop1.ok, true);

    // Unchanged hop back D001 -> D002 must trigger loop detection!
    const hop2 = await taskSvc.transferGrievanceTask(d001Officer, loopTask.taskId, {
      toDepartmentId: "D002",
      reason: "Returning back to Water Supply",
    });
    assert.equal(hop2.ok, false);
    assert.equal(hop2.loopDetected, true);
    assert.equal(hop2.httpStatus, 409);
    assert.equal(hop2.accountableDepartmentId, "D001", "Last valid accountable dept must be preserved");
    assert.ok(hop2.alertId);

    // Verify task is NEEDS_SENIOR_REVIEW and transfer history logged blocked_as_loop=1
    const loopDetail = await taskSvc.getTaskDetail(adminSession, loopTask.taskId);
    assert.equal(loopDetail.task.status, "NEEDS_SENIOR_REVIEW");
    assert.equal(loopDetail.task.department_id, "D001");
    assert.equal(loopDetail.transfers.some((tr) => tr.blocked_as_loop), true);
    console.log("[PASS] Test Case 6: Unchanged A -> B -> A Transfer Loop detected & blocked");

    // TEST CASE 7: Senior Review & Resolution (Unauthorized blocked, Senior authorized succeeds)
    const unauthResolve = await taskSvc.resolveHandoffAlert(d001Officer, hop2.alertId, {
      action: "ASSIGN_DEPARTMENT",
      targetDepartmentId: "D002",
      remarks: "Self-reassign attempt",
    });
    assert.equal(unauthResolve.ok, false);
    assert.equal(unauthResolve.httpStatus, 403);

    const reviewRes = await taskSvc.reviewHandoffAlert(seniorOfficer, hop2.alertId, {
      remarks: "Reviewing road-water boundary records",
    });
    assert.equal(reviewRes.ok, true);

    const resolveRes = await taskSvc.resolveHandoffAlert(seniorOfficer, hop2.alertId, {
      action: "ASSIGN_DEPARTMENT",
      targetDepartmentId: "D002",
      remarks: "Water Supply owns main valve chamber; PWD to assist after.",
    });
    assert.equal(resolveRes.ok, true);
    assert.equal(resolveRes.assignedDepartmentId, "D002");

    // Verify legitimate transfer WITH material change (new evidence/description) is NOT falsely flagged!
    const legitHop = await taskSvc.transferGrievanceTask(d002Officer, loopTask.taskId, {
      toDepartmentId: "D001",
      updatedDescription: "Valve isolated by Water Supply; PWD road kerb cut required now",
      reason: "Water isolation done, transferring for civil kerb repair",
    });
    assert.equal(legitHop.ok, true, "Legitimate transfer after material change must succeed");
    console.log("[PASS] Test Case 7: Senior Officer Review & Resolution + legitimate transfer allowed");

    // TEST CASE 8: Grievance Closure Guard
    const prematureClose = await grvSvc.performWorkflowAction(adminSession, testGrievanceId, {
      action: "RESOLVE",
      resolutionText: "Attempting early close",
    });
    assert.equal(prematureClose.ok, false);
    assert.equal(prematureClose.httpStatus, 409, "Grievance must not close while TASK-C/TASK-D incomplete");

    await taskSvc.updateGrievanceTaskProgress(d001Officer, taskC.task_id, { action: "APPROVE_COMPLETION" });
    await taskSvc.updateGrievanceTaskProgress(d001Officer, taskDRes.taskId, { action: "APPROVE_COMPLETION" });
    const finalClose = await grvSvc.performWorkflowAction(adminSession, testGrievanceId, {
      action: "RESOLVE",
      resolutionText: "All multi-department pipeline, streetlight, and road tasks completed & verified.",
    });
    assert.equal(finalClose.ok, true, "Grievance should resolve once all required tasks are COMPLETED");
    console.log("[PASS] Test Case 8: Grievance Closure Guard verified");

    // TEST CASE 9: Department Authorization & Citizen Privacy
    const crossDeptMutate = await taskSvc.updateGrievanceTaskProgress(d002Officer, taskC.task_id, {
      action: "PROGRESS",
      progressNote: "Cross dept unauthorized edit",
    });
    assert.equal(crossDeptMutate.ok, false);
    assert.equal(crossDeptMutate.httpStatus, 403);

    const citizenWorkflow = await taskSvc.getGrievanceWorkflowOverview(citizenOwner, testGrievanceId);
    assert.equal(citizenWorkflow.ok, false);
    assert.equal(citizenWorkflow.httpStatus, 403);

    const citizenTransferHist = await taskSvc.getTaskTransferHistory(citizenOwner, loopTask.taskId);
    assert.equal(citizenTransferHist.ok, false);
    assert.equal(citizenTransferHist.httpStatus, 403);

    const citizenDetail = await grvSvc.getGrievanceDetail(citizenOwner, testGrievanceId);
    assert.equal(citizenDetail.forbidden, false);
    assert.ok(citizenDetail.linkedTasksSummary);
    assert.equal(
      citizenDetail.auditEvents.some((e) => e.action.includes("HANDOFF_LOOP") || e.action.includes("TRANSFERRED")),
      false,
      "Citizens must never see internal transfer/loop discussions"
    );
    console.log("[PASS] Test Case 9: Department Authorization & Citizen Privacy enforced");

    // TEST CASE 10: Existing Field Task Functionality + Sync to Linked Grievance Task
    const legacyGrvId = "GRV-90002";
    await db.run(
      `INSERT INTO grievances (
         grievance_id, complaint_text, language, category_id, category, subcategory,
         department_id, broad_location_taluka, broad_location_locality,
         submission_date, status, priority, sla_days, sensitive, identity_hiding,
         resolution_actor, ai_auto_closed, data_origin, ai_summary, ai_confidence,
         completeness_status, citizen_user_id, is_quarantined, created_at, updated_at
       ) VALUES (?, 'Standalone field task regression test', 'en', 'C001', 'Roads', 'Potholes', 'D001',
                 'Nanded', 'Taroda', ?, 'In Progress', 'MEDIUM', 5, 0, 0, 'NOT_RESOLVED', 0,
                 'SYNTHETIC_TEST', 'Pothole', 0.9, 'COMPLETE', 'USR-CITIZEN-01', 0, ?, ?)`,
      legacyGrvId,
      nowIso.slice(0, 10),
      nowIso,
      nowIso
    );
    const ftAssign = await fieldSvc.assignTaskToDepartmentStaff(d001Officer, {
      grievanceId: legacyGrvId,
      assignedStaffUserId: d001Staff.userId,
      title: "Inspect Taroda pothole",
    });
    assert.equal(ftAssign.ok, true);
    const ftStart = await fieldSvc.performStaffTaskAction(d001Staff, ftAssign.taskId, "START_WORK", {
      note: "Arrived at Taroda Naka",
    });
    assert.equal(ftStart.ok, true);
    const ftEv = await fieldSvc.submitStaffTaskEvidence(d001Staff, ftAssign.taskId, {
      completionStatus: "COMPLETED",
      workPerformed: "Filled pothole with hotmix asphalt",
      completionNotes: "Compacted & leveled",
      files: [],
    });
    assert.equal(ftEv.ok, true);
    const ftApprove = await fieldSvc.performStaffTaskAction(d001Officer, ftAssign.taskId, "APPROVE_COMPLETION", {
      note: "Verified on site",
    });
    assert.equal(ftApprove.ok, true);
    assert.equal(ftApprove.status, "Completed");
    console.log("[PASS] Test Case 10: Existing field-staff task assignment, progress, evidence & approval preserved");

    console.log("\nALL 10 EXTENSION 03 TEST CASES PASSED!");
  } finally {
    pg.Pool.prototype.query = origQuery;
    pg.Pool.prototype.connect = origConnect;
    await adminPool.query(`DROP SCHEMA IF EXISTS ${schemaName} CASCADE`);
    await adminPool.end();
  }
}

main().catch((err) => {
  console.error("EXTENSION 03 TEST FAILED:", err);
  process.exit(1);
});
