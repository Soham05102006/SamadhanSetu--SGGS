// End-to-end verification of the 14-item Super Admin Sidebar & Command Center on http://127.0.0.1:3000
const BASE = "http://127.0.0.1:3000";

function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

const ADMIN_SESSION = JSON.stringify({ userId: "USR-ADMIN-01" });
const DEPT_OFFICER_SESSION = JSON.stringify({ userId: "USR-OFF-D001" });
const CITIZEN_SESSION = JSON.stringify({ userId: "USR-CITIZEN-01" });

const ADMIN_ROUTES = [
  "/admin",
  "/admin/overview",
  "/admin/complaints",
  "/admin/grievance-officers",
  "/admin/department-officers",
  "/admin/citizens",
  "/admin/leave-reassignment",
  "/admin/departments-sla",
  "/admin/regional-map",
  "/admin/analytics",
  "/admin/communication",
  "/admin/requests",
  "/admin/reports",
  "/admin/ai-monitoring",
  "/admin/audit-settings",
];

async function run() {
  // 1. Verify all 14 Super Admin routes + overview alias render SSR/200 without errors
  for (const route of ADMIN_ROUTES) {
    const res = await fetch(`${BASE}${route}`);
    assert(res.status === 200, `Expected 200 on ${route}, got ${res.status}`);
    const html = await res.text();
    assert(html.includes("Samadhan Setu"), `Expected Samadhan Setu shell markup in ${route}`);
  }
  console.log(`PASS: All ${ADMIN_ROUTES.length} Admin navigation routes returned HTTP 200`);

  // 2. Verify backend RBAC enforcement across new Admin APIs
  const adminOnlyEndpoints = [
    ["GET", "/api/admin/analytics"],
    ["GET", "/api/admin/officers"],
    ["GET", "/api/admin/departments"],
    ["GET", "/api/admin/categories"],
    ["GET", "/api/admin/sla"],
    ["GET", "/api/admin/analytics/detailed"],
    ["GET", "/api/admin/reports"],
    ["GET", "/api/admin/ai-monitoring"],
    ["GET", "/api/admin/settings"],
    ["GET", "/api/admin/operations?kind=system_audit"],
    ["GET", "/api/admin/citizen-requests"],
  ];

  for (const [method, url] of adminOnlyEndpoints) {
    const citRes = await fetch(`${BASE}${url}`, {
      method,
      headers: { "x-samadhan-session": CITIZEN_SESSION },
    });
    assert(citRes.status === 403, `Expected 403 for Citizen on ${method} ${url}, got ${citRes.status}`);

    const offRes = await fetch(`${BASE}${url}`, {
      method,
      headers: { "x-samadhan-session": DEPT_OFFICER_SESSION },
    });
    assert(offRes.status === 403, `Expected 403 for Dept Officer on ${method} ${url}, got ${offRes.status}`);
  }
  // Scoped endpoints accessible to officers must still block Citizens
  for (const url of ["/api/admin/badge", "/api/admin/leave-reassignment", "/api/admin/communications"]) {
    const citRes = await fetch(`${BASE}${url}`, { headers: { "x-samadhan-session": CITIZEN_SESSION } });
    assert(citRes.status === 403, `Expected 403 for Citizen on ${url}, got ${citRes.status}`);

    const offRes = await fetch(`${BASE}${url}`, { headers: { "x-samadhan-session": DEPT_OFFICER_SESSION } });
    assert(offRes.ok, `Expected 200 for scoped Officer on ${url}, got ${offRes.status}`);
  }
  console.log("PASS: Strict backend RBAC enforced across all 14 Admin modules");

  // 3. Verify Dynamic Complaint Count Badge matches real database grievances count
  const badgeRes = await fetch(`${BASE}/api/admin/badge`, {
    headers: { "x-samadhan-session": ADMIN_SESSION },
  });
  assert(badgeRes.ok, `GET /api/admin/badge failed: ${badgeRes.status}`);
  const badgeData = await badgeRes.json();

  const grvRes = await fetch(`${BASE}/api/grievances?page=1&pageSize=1`, {
    headers: { "x-samadhan-session": ADMIN_SESSION },
  });
  assert(grvRes.ok, `GET /api/grievances failed: ${grvRes.status}`);
  const grvData = await grvRes.json();
  assert(
    badgeData.totalComplaints === grvData.kpi.total && badgeData.openComplaints === grvData.kpi.open,
    `Badge counts (${badgeData.totalComplaints}/${badgeData.openComplaints}) do not match grievances KPI (${grvData.kpi.total}/${grvData.kpi.open})`
  );
  console.log(
    `PASS: Dynamic complaint badge matches DB (${badgeData.openComplaints} open / ${badgeData.totalComplaints} total)`
  );

  // 4. Verify Executive Overview enriched analytics
  const overviewRes = await fetch(`${BASE}/api/admin/analytics?range=12`, {
    headers: { "x-samadhan-session": ADMIN_SESSION },
  });
  assert(overviewRes.ok, `GET /api/admin/analytics failed: ${overviewRes.status}`);
  const overview = await overviewRes.json();
  assert(typeof overview.summary.activeOfficers === "number" && overview.summary.activeOfficers > 0, "Expected activeOfficers > 0");
  assert(typeof overview.summary.slaCompliancePct === "number", "Expected slaCompliancePct");
  assert(Array.isArray(overview.byDept) && overview.byDept.length > 0, "Expected byDept stats");
  assert(Array.isArray(overview.byTaluka) && overview.byTaluka.length > 0, "Expected taluka stats in byTaluka");
  console.log("PASS: Executive Overview API returns live officer, SLA compliance, dept, and taluka metrics");

  // 5. Officer CRUD, permissions enforcement, activate/deactivate
  const testEmail = `test.officer.${Date.now()}@samadhansetu.gov.in`;
  const createOffRes = await fetch(`${BASE}/api/admin/officers`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-samadhan-session": ADMIN_SESSION },
    body: JSON.stringify({
      fullName: "E2E Temp Officer",
      emailDemo: testEmail,
      role: "DEPT_OFFICER",
      departmentIds: ["D001"],
      assignedRegion: "Nanded",
      designation: "Junior Engineer",
      permissions: { can_create_work_order: false },
    }),
  });
  assert(createOffRes.status === 201, `Create officer failed: ${createOffRes.status}`);
  const createdOff = await createOffRes.json();
  const tempUserId = createdOff.userId;
  assert(tempUserId && tempUserId.startsWith("USR-OFF-"), `Unexpected officer ID: ${tempUserId}`);

  // Pick a D001 grievance and verify can_create_work_order=false blocks CREATE_MOCK_WORK_ORDER with 403
  const d001ListRes = await fetch(`${BASE}/api/grievances?departmentId=D001&page=1&pageSize=1`, {
    headers: { "x-samadhan-session": ADMIN_SESSION },
  });
  const d001List = await d001ListRes.json();
  const sampleD001Gid = d001List.items[0]?.grievance_id;
  if (sampleD001Gid) {
    const blockedWoRes = await fetch(`${BASE}/api/grievances/${sampleD001Gid}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-samadhan-session": JSON.stringify({ userId: tempUserId }),
      },
      body: JSON.stringify({ action: "CREATE_MOCK_WORK_ORDER", note: "Should be blocked by permission" }),
    });
    assert(
      blockedWoRes.status === 403,
      `Expected 403 when officer lacks can_create_work_order, got ${blockedWoRes.status}`
    );
  }

  // Update officer region + deactivate temp officer cleanly
  const patchOffRes = await fetch(`${BASE}/api/admin/officers`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "x-samadhan-session": ADMIN_SESSION },
    body: JSON.stringify({
      userId: tempUserId,
      assignedRegion: "Kinwat",
      isActive: false,
      permissions: { can_create_work_order: true },
    }),
  });
  assert(patchOffRes.ok, `Patch officer failed: ${patchOffRes.status}`);
  console.log(`PASS: Officer CRUD, granular permission check, region assignment, and deactivation (${tempUserId})`);

  // 6. Leave & Reassignment + Replacement Suggestions + Reassign History
  const submitLeaveRes = await fetch(`${BASE}/api/admin/leave-reassignment`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-samadhan-session": ADMIN_SESSION },
    body: JSON.stringify({
      officerUserId: "USR-OFF-D001",
      leaveType: "Medical",
      startDate: "2027-01-10",
      endDate: "2027-01-12",
      reason: "E2E automated leave workflow check",
    }),
  });
  assert(submitLeaveRes.status === 201, `Submit leave failed: ${submitLeaveRes.status}`);
  const leaveCreated = await submitLeaveRes.json();

  const sugRes = await fetch(`${BASE}/api/admin/leave-reassignment?suggestForOfficerId=USR-OFF-D001`, {
    headers: { "x-samadhan-session": ADMIN_SESSION },
  });
  assert(sugRes.ok, `Replacement suggestions failed: ${sugRes.status}`);
  const sugData = await sugRes.json();
  assert(Array.isArray(sugData.suggestions) && sugData.suggestions.length > 0, "Expected replacement suggestions");

  const rejectLeaveRes = await fetch(`${BASE}/api/admin/leave-reassignment`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "x-samadhan-session": ADMIN_SESSION },
    body: JSON.stringify({
      action: "REVIEW_LEAVE",
      leaveId: leaveCreated.leaveId,
      decision: "Rejected",
      adminRemarks: "Rejected cleanly at end of automated leave test",
    }),
  });
  assert(rejectLeaveRes.ok, `Review leave failed: ${rejectLeaveRes.status}`);

  if (sampleD001Gid) {
    const reassignRes = await fetch(`${BASE}/api/admin/leave-reassignment`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-samadhan-session": ADMIN_SESSION },
      body: JSON.stringify({
        action: "REASSIGN_COMPLAINTS",
        grievanceIds: [sampleD001Gid],
        toUserId: "USR-OFF-D001",
        reason: "E2E reassignment history verification",
      }),
    });
    assert(reassignRes.ok, `Reassign complaints failed: ${reassignRes.status}`);
  }
  console.log("PASS: Leave submission, eligible replacement suggestions, decision review, and reassignment log");

  // 7. Departments, Categories & SLA CRUD + 409 deletion safeguards
  const guardDeptDelRes = await fetch(`${BASE}/api/admin/departments?departmentId=D001`, {
    method: "DELETE",
    headers: { "x-samadhan-session": ADMIN_SESSION },
  });
  assert(guardDeptDelRes.status === 409, `Expected 409 deleting referenced dept D001, got ${guardDeptDelRes.status}`);

  const guardCatDelRes = await fetch(`${BASE}/api/admin/categories?categoryId=C001`, {
    method: "DELETE",
    headers: { "x-samadhan-session": ADMIN_SESSION },
  });
  assert(guardCatDelRes.status === 409, `Expected 409 deleting referenced category C001, got ${guardCatDelRes.status}`);

  const createDeptRes = await fetch(`${BASE}/api/admin/departments`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-samadhan-session": ADMIN_SESSION },
    body: JSON.stringify({
      department_id: "D999",
      department_name: "Temp QA Audit Dept",
      service_scope: "Automated test verification",
      default_sla_days: 7,
      escalation_hours: 48,
      assignment_rule: "ROUND_ROBIN_LEAST_LOAD",
    }),
  });
  assert(createDeptRes.status === 201, `Create temp dept D999 failed: ${createDeptRes.status}`);

  const createCatRes = await fetch(`${BASE}/api/admin/categories`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-samadhan-session": ADMIN_SESSION },
    body: JSON.stringify({
      category_id: "C999",
      category: "QA",
      subcategory: "Temp Subcategory",
      responsible_department_id: "D999",
      sla_days: 6,
      default_priority: "LOW",
    }),
  });
  assert(createCatRes.status === 201, `Create temp category C999 failed: ${createCatRes.status}`);

  const delCatRes = await fetch(`${BASE}/api/admin/categories?categoryId=C999`, {
    method: "DELETE",
    headers: { "x-samadhan-session": ADMIN_SESSION },
  });
  assert(delCatRes.ok, `Cleanup delete C999 failed: ${delCatRes.status}`);

  const delDeptRes = await fetch(`${BASE}/api/admin/departments?departmentId=D999`, {
    method: "DELETE",
    headers: { "x-samadhan-session": ADMIN_SESSION },
  });
  assert(delDeptRes.ok, `Cleanup delete D999 failed: ${delDeptRes.status}`);

  const slaRes = await fetch(`${BASE}/api/admin/sla`, {
    headers: { "x-samadhan-session": ADMIN_SESSION },
  });
  assert(slaRes.ok, `GET /api/admin/sla failed: ${slaRes.status}`);
  const slaData = await slaRes.json();
  assert(Array.isArray(slaData.rules) && slaData.rules.length >= 4, "Expected seeded SLA escalation rules");
  console.log("PASS: Depts, Categories & SLA CRUD + 409 deletion safeguards verified cleanly");

  // 8 & 9. Regional Map + Detailed Backend Analytics
  const mapRes = await fetch(`${BASE}/api/staff/map`, {
    headers: { "x-samadhan-session": ADMIN_SESSION },
  });
  assert(mapRes.ok, `GET /api/staff/map failed: ${mapRes.status}`);
  const mapData = await mapRes.json();
  assert(
    Array.isArray(mapData.talukas) &&
      mapData.talukas.length >= 15 &&
      mapData.talukas.some((t) => t.taluka === "Nanded"),
    `Expected >= 15 talukas including Nanded from map endpoint, got ${mapData.talukas?.length}`
  );

  const detailedMonthly = await fetch(`${BASE}/api/admin/analytics/detailed?granularity=monthly`, {
    headers: { "x-samadhan-session": ADMIN_SESSION },
  });
  assert(detailedMonthly.ok, `Detailed monthly analytics failed: ${detailedMonthly.status}`);
  const detailedJson = await detailedMonthly.json();
  assert(Array.isArray(detailedJson.departmentPerformance), "Expected departmentPerformance array");
  assert(Array.isArray(detailedJson.officerPerformance), "Expected officerPerformance array");
  assert(detailedJson.resolutionTimeAnalysis && detailedJson.slaSummary, "Expected resolutionTimeAnalysis & slaSummary");
  console.log("PASS: Regional 2D Map & Detailed Analytics backend endpoints verified");

  // 10. Centralized Communication (honest non-simulation of Email/WhatsApp)
  const portalSendRes = await fetch(`${BASE}/api/admin/communications`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-samadhan-session": ADMIN_SESSION },
    body: JSON.stringify({
      audienceType: "ANNOUNCEMENT",
      channel: "PORTAL_INBOX",
      subject: "E2E Governance Broadcast",
      body: "Testing in-app announcement delivery logging.",
    }),
  });
  assert(portalSendRes.status === 201, `Portal announcement dispatch failed: ${portalSendRes.status}`);

  const emailSendRes = await fetch(`${BASE}/api/admin/communications`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-samadhan-session": ADMIN_SESSION },
    body: JSON.stringify({
      audienceType: "DEPT_OFFICER",
      recipientUserId: "USR-OFF-D001",
      channel: "EMAIL",
      subject: "Unconfigured Email Test",
      body: "Should not pretend email was sent without SMTP configuration.",
    }),
  });
  assert(emailSendRes.status === 201, `Email dispatch attempt check failed: ${emailSendRes.status}`);
  const emailSendJson = await emailSendRes.json();
  const emailStatus = emailSendJson.results?.[0]?.status;
  assert(
    emailStatus === "BLOCKED_POLICY" || emailStatus === "FAILED_NOT_CONFIGURED",
    `Expected honest BLOCKED_POLICY or FAILED_NOT_CONFIGURED on unconfigured email, got ${emailStatus}`
  );
  console.log(`PASS: Communication Center delivers in-portal notices & honestly reports ${emailStatus} for Email`);

  // 11. Requests Management (Internal Requests + Citizen Requests)
  const citReqRes = await fetch(`${BASE}/api/admin/citizen-requests`, {
    headers: { "x-samadhan-session": ADMIN_SESSION },
  });
  assert(citReqRes.ok, `GET /api/admin/citizen-requests failed: ${citReqRes.status}`);
  const intReqRes = await fetch(`${BASE}/api/requests?box=all`, {
    headers: { "x-samadhan-session": ADMIN_SESSION },
  });
  assert(intReqRes.ok, `GET /api/requests failed: ${intReqRes.status}`);
  console.log("PASS: Requests Management (internal + citizen clarifications/disputes) verified");

  // 12. Reports & Export (JSON, CSV, XLSX zip magic PK, PDF %PDF-)
  const repJsonRes = await fetch(`${BASE}/api/admin/reports?reportType=complaints&format=json`, {
    headers: { "x-samadhan-session": ADMIN_SESSION },
  });
  assert(repJsonRes.ok, `GET report JSON failed: ${repJsonRes.status}`);

  const csvRes = await fetch(`${BASE}/api/admin/reports?reportType=departments&format=csv`, {
    headers: { "x-samadhan-session": ADMIN_SESSION },
  });
  const csvText = await csvRes.text();
  assert(csvRes.ok && csvText.includes("Dept ID") && csvText.includes("Department Name"), "CSV export header check failed");

  const xlsxRes = await fetch(`${BASE}/api/admin/reports?reportType=officers&format=xlsx`, {
    headers: { "x-samadhan-session": ADMIN_SESSION },
  });
  const xlsxBuf = new Uint8Array(await xlsxRes.arrayBuffer());
  assert(xlsxRes.ok && xlsxBuf[0] === 0x50 && xlsxBuf[1] === 0x4b, "XLSX binary ZIP magic header check failed");

  const pdfRes = await fetch(`${BASE}/api/admin/reports?reportType=sla&format=pdf`, {
    headers: { "x-samadhan-session": ADMIN_SESSION },
  });
  const pdfText = await pdfRes.text();
  assert(pdfRes.ok && pdfText.startsWith("%PDF-1.4"), "PDF header check failed");
  console.log("PASS: Reports & Export verified for JSON, CSV, XLSX (PK ZIP), and PDF (%PDF-1.4)");

  // 13. AI Monitoring & Eval
  const aiMonRes = await fetch(`${BASE}/api/admin/ai-monitoring`, {
    headers: { "x-samadhan-session": ADMIN_SESSION },
  });
  assert(aiMonRes.ok, `GET /api/admin/ai-monitoring failed: ${aiMonRes.status}`);
  const aiMonJson = await aiMonRes.json();
  assert(aiMonJson.serviceStatus?.policyGateEnforced === true, "Expected policyGateEnforced=true");
  assert(Array.isArray(aiMonJson.agentPerformance) && aiMonJson.agentPerformance.length >= 1, "Expected agentPerformance metrics");

  const evalPostRes = await fetch(`${BASE}/api/admin/eval`, {
    method: "POST",
    headers: { "x-samadhan-session": ADMIN_SESSION },
  });
  assert(evalPostRes.ok, `POST /api/admin/eval failed: ${evalPostRes.status}`);
  const evalJson = await evalPostRes.json();
  assert(evalJson.report?.failedCount === 0, `Expected 0 eval failures, got ${evalJson.report?.failedCount}`);
  console.log(`PASS: AI Monitoring & Eval verified (${evalJson.report.passedCount}/${evalJson.report.totalCases} eval passed)`);

  // 14. Audit Logs Immutability + Security Login Tracking + System Settings Invariant Protection
  for (const method of ["DELETE", "PATCH", "PUT"]) {
    const immutRes = await fetch(`${BASE}/api/admin/operations`, {
      method,
      headers: { "x-samadhan-session": ADMIN_SESSION },
    });
    assert(immutRes.status === 405, `Expected 405 on ${method} /api/admin/operations, got ${immutRes.status}`);
  }

  // Session login switch writes security event
  const sessRes = await fetch(`${BASE}/api/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId: "USR-ADMIN-01" }),
  });
  assert(sessRes.ok, `POST /api/session failed: ${sessRes.status}`);

  const secLogRes = await fetch(`${BASE}/api/admin/operations?kind=security&page=1&pageSize=10`, {
    headers: { "x-samadhan-session": ADMIN_SESSION },
  });
  assert(secLogRes.ok, `GET security logs failed: ${secLogRes.status}`);
  const secLogs = await secLogRes.json();
  assert(
    secLogs.items.some((ev) => ev.action === "SESSION_LOGIN_SWITCH"),
    "Expected SESSION_LOGIN_SWITCH recorded in security audit events"
  );

  // Settings lock invariant check
  const unlockRes = await fetch(`${BASE}/api/admin/settings`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "x-samadhan-session": ADMIN_SESSION },
    body: JSON.stringify({
      settings: [{ setting_key: "sensitive_requires_human_review", setting_value: "false" }],
    }),
  });
  assert(unlockRes.status === 400, `Expected 400 trying to disable safety invariant, got ${unlockRes.status}`);
  console.log("PASS: Audit immutability (405), login security events, and settings safety locks verified");
  console.log("\nALL SUPER ADMIN COMMAND CENTER E2E CHECKS PASSED!");
}

run().catch((err) => {
  console.error("\nVERIFY FAILED:", err);
  process.exit(1);
});
