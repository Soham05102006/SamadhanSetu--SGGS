// End-to-end verification against running Next.js server on http://127.0.0.1:3000
const BASE = "http://127.0.0.1:3000";

function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

async function run() {
  // 1. Check seeded meta (20 departments, 30 categories, 16 talukas, persisted demo accounts)
  const metaRes = await fetch(`${BASE}/api/meta`);
  assert(metaRes.ok, `GET /api/meta failed: ${metaRes.status}`);
  const meta = await metaRes.json();
  assert(meta.departments.length === 20, `Expected 20 departments, got ${meta.departments.length}`);
  assert(meta.categories.length === 30, `Expected 30 categories, got ${meta.categories.length}`);
  assert(meta.talukas.length === 16, `Expected 16 talukas, got ${meta.talukas.length}`);
  assert(meta.accounts.length >= 11, `Expected >= 11 demo accounts, got ${meta.accounts.length}`);
  console.log("PASS: Seeded 20 departments, 30 categories, 16 talukas, and demo accounts");

  // 2. Citizen & spoofed-role header cannot access staff queue or admin analytics
  const citizenQueueRes = await fetch(`${BASE}/api/grievances`);
  assert(citizenQueueRes.status === 403, `Expected 403 for Citizen on /api/grievances, got ${citizenQueueRes.status}`);

  const spoofedAdminRes = await fetch(`${BASE}/api/admin/analytics`, {
    headers: { "x-samadhan-session": JSON.stringify({ role: "ADMIN", actorName: "Spoofer" }) },
  });
  assert(spoofedAdminRes.status === 403, `Expected 403 for spoofed role header without userId, got ${spoofedAdminRes.status}`);
  console.log("PASS: RBAC blocks Citizen & spoofed headers from staff/admin endpoints (403)");

  // 3. Triage preview (Hindi sensitive electrical hazard)
  const previewRes = await fetch(`${BASE}/api/triage/preview`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      complaintText: "किनवट में बिजली का तार खुला लटक रहा है, तुरंत जांच की आवश्यकता है।",
      language: "hi",
      taluka: "Kinwat",
      locality: "Kinwat Town",
    }),
  });
  assert(previewRes.ok, "Preview failed");
  const preview = await previewRes.json();
  assert(preview.category.category_id === "C010", `Expected C010, got ${preview.category.category_id}`);
  assert(preview.category.sensitive === true, "Expected sensitive=true");
  assert(preview.policyFlags.includes("SENSITIVE_MANDATORY_HUMAN_REVIEW"), "Expected mandatory human review flag");
  console.log("PASS: Multilingual AI triage + Category Master policy flags (C010 sensitive)");

  // 4. Unconfirmed submission rejected (400)
  const unconfRes = await fetch(`${BASE}/api/grievances`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      complaintText: "Pothole near Mukhed Town",
      language: "en",
      taluka: "Mukhed",
      locality: "Mukhed Town",
      confirmed: false,
    }),
  });
  assert(unconfRes.status === 400, `Expected 400 for unconfirmed submission, got ${unconfRes.status}`);
  console.log("PASS: Citizen confirmation enforced on backend (400 when unconfirmed)");

  // 5. Confirmed submission creates GRV-XXXXX owned by USR-CITIZEN-01
  const createRes = await fetch(`${BASE}/api/grievances`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      complaintText: "Pothole near Mukhed Town bus stand causing traffic issues.",
      language: "en",
      taluka: "Mukhed",
      locality: "Mukhed Town",
      confirmed: true,
    }),
  });
  assert(createRes.status === 201, `Expected 201, got ${createRes.status}`);
  const created = await createRes.json();
  assert(created.grievanceId.startsWith("GRV-"), `Expected GRV-XXXXX, got ${created.grievanceId}`);
  console.log(`PASS: Confirmed submission created ${created.grievanceId} (Incident: ${created.incidentId ?? "none"})`);

  // 6. Staff workflow RBAC using persisted userId accounts
  const opHeader = JSON.stringify({ userId: "USR-OP-D001" });
  const opResolveRes = await fetch(`${BASE}/api/grievances/${created.grievanceId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "x-samadhan-session": opHeader },
    body: JSON.stringify({ action: "RESOLVE" }),
  });
  assert(opResolveRes.status === 403, `Expected 403 for Operator RESOLVE, got ${opResolveRes.status}`);

  // Cross-department isolation: Water Operator (D002) cannot access D001 case
  const otherOpHeader = JSON.stringify({ userId: "USR-OP-D002" });
  const crossDeptRes = await fetch(`${BASE}/api/grievances/${created.grievanceId}`, {
    headers: { "x-samadhan-session": otherOpHeader },
  });
  assert(crossDeptRes.status === 403, `Expected 403 for D002 accessing D001 case, got ${crossDeptRes.status}`);

  const opReviewRes = await fetch(`${BASE}/api/grievances/${created.grievanceId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "x-samadhan-session": opHeader },
    body: JSON.stringify({ action: "OPERATOR_REVIEW" }),
  });
  assert(opReviewRes.ok, `Operator review failed: ${opReviewRes.status}`);

  // 7. Dept Officer forwards to Category Officer
  const offHeader = JSON.stringify({ userId: "USR-OFF-D001" });
  const offFwdRes = await fetch(`${BASE}/api/grievances/${created.grievanceId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "x-samadhan-session": offHeader },
    body: JSON.stringify({ action: "FORWARD_TO_CATEGORY_OFFICER" }),
  });
  assert(offFwdRes.ok, `Dept Officer forward failed: ${offFwdRes.status}`);

  // 8. Category Grievance Officer resolves
  const catHeader = JSON.stringify({ userId: "USR-CAT-INFRA" });
  const catResolveRes = await fetch(`${BASE}/api/grievances/${created.grievanceId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "x-samadhan-session": catHeader },
    body: JSON.stringify({ action: "RESOLVE", resolutionText: "Road patch team scheduled (Demo)." }),
  });
  assert(catResolveRes.ok, `Category Officer resolve failed: ${catResolveRes.status}`);
  const resolvedDetail = await catResolveRes.json();
  assert(resolvedDetail.grievance.status === "Resolved", "Expected Resolved status");

  // Invalid workflow transition: cannot OPERATOR_REVIEW a Resolved case
  const invalidTransRes = await fetch(`${BASE}/api/grievances/${created.grievanceId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "x-samadhan-session": opHeader },
    body: JSON.stringify({ action: "OPERATOR_REVIEW" }),
  });
  assert(invalidTransRes.status === 400, `Expected 400 for invalid transition Resolved -> Operator Review, got ${invalidTransRes.status}`);
  console.log("PASS: Assignment-based RBAC, cross-department isolation, and state machine validation verified");

  // 9. Verify 6-Agent Pipeline, Trace Link Authorization, Idempotency & 3 Demo Scenarios
  const adminHeader = JSON.stringify({ userId: "USR-ADMIN-01" });
  const scen1 = await fetch(`${BASE}/api/demo/scenarios`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-samadhan-session": adminHeader },
    body: JSON.stringify({ scenarioId: "ROUTINE_AUTO" }),
  }).then((r) => r.json());
  assert(scen1.ok && scen1.primaryId, "Scenario 1 failed");
  const d1 = await fetch(`${BASE}/api/grievances/${scen1.primaryId}`, {
    headers: { "x-samadhan-session": adminHeader },
  }).then((r) => r.json());
  assert(d1.agentRuns.length === 6, `Expected 6 agent runs, got ${d1.agentRuns.length}`);
  assert(d1.workOrders.length === 1, "Expected 1 mock work order for Routine Auto scenario");
  assert(d1.traceInfo && d1.traceInfo.traceId.startsWith("TRC-"), "Expected traceId");

  // Trace endpoint: Citizen blocked (403), Admin allowed (200)
  const citizenTraceRes = await fetch(`${BASE}${d1.traceInfo.localUrl}`);
  assert(citizenTraceRes.status === 403, `Expected 403 for Citizen on trace endpoint, got ${citizenTraceRes.status}`);
  const traceRes = await fetch(`${BASE}${d1.traceInfo.localUrl}`, {
    headers: { "x-samadhan-session": adminHeader },
  });
  assert(traceRes.ok, "Trace endpoint failed for Admin");
  const traceData = await traceRes.json();
  assert(traceData.spans.length === 6, "Expected 6 spans in trace");

  // Idempotent re-run does NOT duplicate mock work orders
  await fetch(`${BASE}/api/grievances/${scen1.primaryId}/agents`, {
    method: "POST",
    headers: { "x-samadhan-session": adminHeader },
  });
  const d1After = await fetch(`${BASE}/api/grievances/${scen1.primaryId}`, {
    headers: { "x-samadhan-session": adminHeader },
  }).then((r) => r.json());
  assert(d1After.workOrders.length === 1, "Idempotency check failed: duplicated work order");

  // Scenario 2: Sensitive + Identity-Hidden Case (C010)
  const scen2 = await fetch(`${BASE}/api/demo/scenarios`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-samadhan-session": adminHeader },
    body: JSON.stringify({ scenarioId: "SENSITIVE_HOLD" }),
  }).then((r) => r.json());
  const d2 = await fetch(`${BASE}/api/grievances/${scen2.primaryId}`, {
    headers: { "x-samadhan-session": adminHeader },
  }).then((r) => r.json());
  assert(d2.grievance.routing_mode === "HUMAN_REVIEW", "Expected HUMAN_REVIEW for sensitive case");
  assert(d2.workOrders.length === 0, "Sensitive case must not create automated work order");
  assert(d2.grievance.citizen_name === "Protected Identity", `Expected masked identity, got ${d2.grievance.citizen_name}`);

  // Scenario 3: Incident Grouping & SLA Risk
  const scen3 = await fetch(`${BASE}/api/demo/scenarios`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-samadhan-session": adminHeader },
    body: JSON.stringify({ scenarioId: "INCIDENT_SLA_ESCALATION" }),
  }).then((r) => r.json());
  assert(scen3.grievanceIds.length === 2, "Expected 2 separate citizen grievances for Scenario 3");
  const d3 = await fetch(`${BASE}/api/grievances/${scen3.primaryId}`, {
    headers: { "x-samadhan-session": adminHeader },
  }).then((r) => r.json());
  assert(d3.incident !== null, "Expected incident cluster");
  assert(d3.grievance.sla_risk_level === "HIGH", `Expected HIGH SLA risk, got ${d3.grievance.sla_risk_level}`);
  console.log("PASS: 6-Agent Pipeline, Trace Auth, Identity Masking, Idempotency & 3 Demo Scenarios verified");

  // 10. Citizen Dispute Ownership & Admin RBAC
  // Citizen cannot dispute a seeded case they do not own (GRV-00008 is Closed, citizen_user_id is null)
  const nonOwnerDispute = await fetch(`${BASE}/api/grievances/GRV-00008`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "CITIZEN_DISPUTE", note: "Not my case" }),
  });
  assert(nonOwnerDispute.status === 403, `Expected 403 for non-owner dispute, got ${nonOwnerDispute.status}`);

  // Owner citizen CAN dispute their own Resolved case
  const disputeRes = await fetch(`${BASE}/api/grievances/${created.grievanceId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "CITIZEN_DISPUTE", note: "Pothole is still not patched on site." }),
  });
  assert(disputeRes.ok, `Owner citizen dispute failed: ${disputeRes.status}`);
  const disputedDetail = await disputeRes.json();
  assert(disputedDetail.grievance.status === "Disputed", "Expected Disputed status");

  const nonAdminAnalytics = await fetch(`${BASE}/api/admin/analytics`, {
    headers: { "x-samadhan-session": opHeader },
  });
  assert(nonAdminAnalytics.status === 403, `Expected 403 for Operator on admin analytics, got ${nonAdminAnalytics.status}`);

  const adminAnalytics = await fetch(`${BASE}/api/admin/analytics`, {
    headers: { "x-samadhan-session": adminHeader },
  });
  assert(adminAnalytics.ok, "Expected Admin analytics 200");
  console.log("PASS: Citizen ownership enforcement & Explicit Admin RBAC verified");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
