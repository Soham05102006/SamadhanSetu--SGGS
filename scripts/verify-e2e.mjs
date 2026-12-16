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
  assert(meta.accounts.length >= 8, `Expected >= 8 demo accounts, got ${meta.accounts.length}`);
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

  // 6. Staff workflow RBAC using persisted userId accounts (Operator tasks transferred to Dept Officer)
  const opHeader = JSON.stringify({ userId: "USR-OFF-D001" });
  const citizenResolveRes = await fetch(`${BASE}/api/grievances/${created.grievanceId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "x-samadhan-session": JSON.stringify({ userId: "USR-CITIZEN-01" }) },
    body: JSON.stringify({ action: "RESOLVE" }),
  });
  assert(citizenResolveRes.status === 403, `Expected 403 for Citizen RESOLVE, got ${citizenResolveRes.status}`);

  // Cross-department isolation: Water Operator (D002) cannot access D001 case
  const otherOpHeader = JSON.stringify({ userId: "USR-OFF-D002" });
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

  // 11. Multilingual (EN / HI / MR) end-to-end verification
  // 11a. Marathi (mr) routine complaint: preserves verbatim text, staff sees language='mr', citizen gets Marathi notification
  const mrText = "रस्त्यावर मोठा खड्डा पडला आहे, नांदेड वजिराबाद परिसरात अपघात होण्याचा धोका आहे.";
  const mrSubRes = await fetch(`${BASE}/api/grievances`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      complaintText: mrText,
      language: "mr",
      taluka: "Nanded",
      locality: "Vazirabad",
      confirmed: true,
    }),
  });
  assert(mrSubRes.status === 201, `Marathi submission failed: ${mrSubRes.status}`);
  const mrCreated = await mrSubRes.json();
  const mrStaffDetail = await fetch(`${BASE}/api/grievances/${mrCreated.grievanceId}`, {
    headers: { "x-samadhan-session": adminHeader },
  }).then((r) => r.json());
  assert(mrStaffDetail.grievance.complaint_text === mrText, "Original Marathi text was altered");
  assert(mrStaffDetail.grievance.language === "mr", `Expected language='mr', got ${mrStaffDetail.grievance.language}`);
  assert(mrStaffDetail.grievance.ai_summary.length > 0, "Expected normalized English AI summary for staff");
  const mrNotif = mrStaffDetail.notifications.find((n) => n.channel === "CITIZEN_INBOX_DEMO");
  assert(mrNotif && mrNotif.message.includes("तुमची तक्रार"), "Expected Marathi citizen notification");

  // 11b. Hindi (hi) missing-location complaint: localized Hindi follow-up & info_request
  const hiMissingText = "यहाँ नाली जाम है और पानी भर रहा है।";
  const hiPreview = await fetch(`${BASE}/api/triage/preview`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ complaintText: hiMissingText, language: "hi" }),
  }).then((r) => r.json());
  assert(hiPreview.completenessStatus === "NEEDS_INFO", "Expected NEEDS_INFO for missing location");
  assert(
    hiPreview.followUpQuestions.some((q) => q.includes("नांदेड़ जिले के किस तालुका")),
    "Expected localized Hindi follow-up question"
  );

  const hiSubRes = await fetch(`${BASE}/api/grievances`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      complaintText: hiMissingText,
      language: "hi",
      taluka: "",
      locality: "",
      confirmed: true,
    }),
  });
  assert(hiSubRes.status === 201, `Hindi missing-info submission failed: ${hiSubRes.status}`);
  const hiCreated = await hiSubRes.json();
  assert(hiCreated.status === "Needs Info", `Expected 'Needs Info', got ${hiCreated.status}`);
  const hiDetail = await fetch(`${BASE}/api/grievances/${hiCreated.grievanceId}`, {
    headers: { "x-samadhan-session": adminHeader },
  }).then((r) => r.json());
  assert(hiDetail.grievance.complaint_text === hiMissingText, "Original Hindi text was altered");
  assert(hiDetail.grievance.language === "hi", "Expected language='hi'");
  assert(
    hiDetail.infoRequests.length === 1 && hiDetail.infoRequests[0].question.includes("तालुका"),
    "Expected persisted Hindi info_request"
  );
  console.log("PASS: Multilingual (EN/HI/MR) submission, verbatim text preservation, localized missing-info & notifications verified");

  // 12. Cross-Language Incident Grouping Verification
  const testDate = "2026-12-13";
  const oldDate = "2026-10-01"; // outside 14-day window

  // 12a. English & Hindi reports of same issue (water pipe leak) at same locality (Barad, Mudkhed) & time
  const enLeak = await fetch(`${BASE}/api/grievances`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      complaintText: "Main water pipeline is leaking near Barad square since morning.",
      language: "en",
      taluka: "Mudkhed",
      locality: "Barad",
      submissionDate: testDate,
      confirmed: true,
    }),
  }).then((r) => r.json());

  const hiLeak = await fetch(`${BASE}/api/grievances`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      complaintText: "बरड चौक के पास पानी की पाइपलाइन से लगातार रिसाव हो रहा है।",
      language: "hi",
      taluka: "Mudkhed",
      locality: "Barad",
      submissionDate: testDate,
      confirmed: true,
    }),
  }).then((r) => r.json());
  assert(hiLeak.incidentId !== null, "Expected EN + HI same issue/location/time to form an incident group");

  const enLeakDetail = await fetch(`${BASE}/api/grievances/${enLeak.grievanceId}`, {
    headers: { "x-samadhan-session": adminHeader },
  }).then((r) => r.json());
  const hiLeakDetail = await fetch(`${BASE}/api/grievances/${hiLeak.grievanceId}`, {
    headers: { "x-samadhan-session": adminHeader },
  }).then((r) => r.json());
  assert(
    enLeakDetail.grievance.incident_id === hiLeakDetail.grievance.incident_id,
    "EN and HI reports must link to the same incident_id"
  );
  assert(enLeak.grievanceId !== hiLeak.grievanceId, "Separate grievance IDs must be preserved");
  assert(hiLeakDetail.grievance.language === "hi", "HI language must be preserved");

  // 12b. Hindi & Marathi reports of same issue (pothole) at same locality (Tamsa, Hadgaon) & time
  const hiRoad = await fetch(`${BASE}/api/grievances`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      complaintText: "तामसा मुख्य सड़क पर बड़ा गड्ढा है, वाहन चालकों को खतरा है।",
      language: "hi",
      taluka: "Hadgaon",
      locality: "Tamsa",
      submissionDate: testDate,
      confirmed: true,
    }),
  }).then((r) => r.json());

  const mrRoad = await fetch(`${BASE}/api/grievances`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      complaintText: "तामसा मुख्य रस्त्यावर मोठा खड्डा पडला आहे.",
      language: "mr",
      taluka: "Hadgaon",
      locality: "Tamsa",
      submissionDate: testDate,
      confirmed: true,
    }),
  }).then((r) => r.json());
  assert(mrRoad.incidentId !== null, "Expected HI + MR same issue/location/time to form an incident group");

  // 12c. Similar complaint at DIFFERENT location (Kuntur, Biloli) must remain separate
  const diffLocLeak = await fetch(`${BASE}/api/grievances`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      complaintText: "Water pipeline is leaking near Kuntur bus stand.",
      language: "en",
      taluka: "Biloli",
      locality: "Kuntur",
      submissionDate: testDate,
      confirmed: true,
    }),
  }).then((r) => r.json());
  assert(
    diffLocLeak.incidentId !== hiLeak.incidentId,
    "Same issue at different location must not join Barad incident"
  );

  // 12d. Different issue (streetlight) at SAME location (Barad, Mudkhed) must remain separate
  const diffIssueBarad = await fetch(`${BASE}/api/grievances`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      complaintText: "Streetlight is switched off near Barad temple lane.",
      language: "en",
      taluka: "Mudkhed",
      locality: "Barad",
      submissionDate: testDate,
      confirmed: true,
    }),
  }).then((r) => r.json());
  assert(
    diffIssueBarad.incidentId !== hiLeak.incidentId,
    "Different issue at same location must not join Barad water leak incident"
  );

  // 12e. Same issue & location OUTSIDE 14-day window (2026-10-01) must remain separate
  const oldBaradLeak = await fetch(`${BASE}/api/grievances`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      complaintText: "Water pipeline leakage reported near Barad main road.",
      language: "en",
      taluka: "Mudkhed",
      locality: "Barad",
      submissionDate: oldDate,
      confirmed: true,
    }),
  }).then((r) => r.json());
  assert(
    oldBaradLeak.incidentId !== hiLeak.incidentId,
    "Report outside 14-day window must not join 2026-12-13 Barad incident"
  );
  console.log("PASS: Cross-language incident grouping (EN+HI, HI+MR, diff location, diff issue, out-of-window) verified");

  // 13. AI Quality & Evaluation Center: Admin-only RBAC & non-mutation check
  for (const uid of ["USR-CITIZEN-01", "USR-OFF-D001", "USR-OFF-D001", "USR-CAT-INFRA"]) {
    const hdr = { "x-samadhan-session": JSON.stringify({ userId: uid }) };
    const getForbidden = await fetch(`${BASE}/api/admin/eval`, {
      headers: hdr,
    });
    assert(getForbidden.status === 403, `Expected 403 GET /api/admin/eval for ${uid}, got ${getForbidden.status}`);
    const postForbidden = await fetch(`${BASE}/api/admin/eval`, {
      method: "POST",
      headers: hdr,
    });
    assert(postForbidden.status === 403, `Expected 403 POST /api/admin/eval for ${uid}, got ${postForbidden.status}`);
  }

  const adminHdr = { "x-samadhan-session": JSON.stringify({ userId: "USR-ADMIN-01" }) };
  const beforeAnalytics = await fetch(`${BASE}/api/admin/analytics`, {
    headers: adminHdr,
  }).then((r) => r.json());
  const beforeTotalGrievances = beforeAnalytics.byStatus.reduce((s, r) => s + Number(r.count || 0), 0);

  const evalPostRes = await fetch(`${BASE}/api/admin/eval`, {
    method: "POST",
    headers: adminHdr,
  });
  assert(evalPostRes.status === 200, `Expected 200 POST /api/admin/eval for Admin, got ${evalPostRes.status}`);
  const evalData = await evalPostRes.json();
  assert(evalData.report && evalData.report.isSyntheticFixtureResult === true, "Expected synthetic fixture disclaimer flag");
  assert(evalData.report.totalCases >= 19, `Expected >= 19 eval cases, got ${evalData.report.totalCases}`);
  assert(evalData.report.failedCount === 0, `Expected 0 failed eval cases, got ${evalData.report.failedCount}`);
  assert(evalData.report.metrics.policyViolationCount === 0, "Expected 0 policy violations");

  const afterAnalytics = await fetch(`${BASE}/api/admin/analytics`, {
    headers: adminHdr,
  }).then((r) => r.json());
  const afterTotalGrievances = afterAnalytics.byStatus.reduce((s, r) => s + Number(r.count || 0), 0);
  assert(
    beforeTotalGrievances === afterTotalGrievances && beforeAnalytics.aiStats.totalRuns === afterAnalytics.aiStats.totalRuns,
    "Running AI Quality Evaluation must not mutate grievances or agent_runs"
  );
  console.log("PASS: AI Quality Center Admin-only RBAC (403 for non-admin) and non-mutating evaluation verified");

  // 14. Incident Cluster API, Operator Filters & Cross-Language Cluster Inspection
  const enBaradDrain = await fetch(`${BASE}/api/grievances`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      complaintText: "Blocked drain overflowing near Barad Bazaar lane for two days.",
      language: "en",
      taluka: "Mudkhed",
      locality: "Barad Bazaar",
      submissionDate: testDate,
      confirmed: true,
    }),
  }).then((r) => r.json());

  const hiBaradDrain = await fetch(`${BASE}/api/grievances`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      complaintText: "बराद बाजार लेन में नाली में जलजमाव है और पानी भर रहा है।",
      language: "hi",
      taluka: "Mudkhed",
      locality: "Barad Bazaar",
      submissionDate: testDate,
      confirmed: true,
    }),
  }).then((r) => r.json());

  const mrBaradDrain = await fetch(`${BASE}/api/grievances`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      complaintText: "बराद बाजार लेन मध्ये गटार तुंबलेली आहे आणि पाणी साचले आहे.",
      language: "mr",
      taluka: "Mudkhed",
      locality: "Barad Bazaar",
      submissionDate: testDate,
      confirmed: true,
    }),
  }).then((r) => r.json());

  assert(
    enBaradDrain.incidentId &&
      enBaradDrain.incidentId === hiBaradDrain.incidentId &&
      hiBaradDrain.incidentId === mrBaradDrain.incidentId,
    "3+ cross-language drainage reports at Barad Bazaar must share one confirmed incidentId"
  );
  assert(
    enBaradDrain.grievanceId !== hiBaradDrain.grievanceId &&
      hiBaradDrain.grievanceId !== mrBaradDrain.grievanceId,
    "Each citizen report must preserve its own grievanceId"
  );

  // Operator D001 sees only D001 clusters; Operator D002 does not see D001/D003 clusters
  const op1Hdr = { "x-samadhan-session": JSON.stringify({ userId: "USR-OFF-D001" }) };
  const op2Hdr = { "x-samadhan-session": JSON.stringify({ userId: "USR-OFF-D002" }) };

  const op1Clusters = await fetch(`${BASE}/api/incidents?groupingFilter=CONFIRMED_GROUPS`, {
    headers: op1Hdr,
  }).then((r) => r.json());
  assert(
    op1Clusters.clusters.every((c) => c.departmentId === "D001"),
    "Operator D001 incident clusters must be strictly scoped to D001"
  );

  const op2Barad = await fetch(
    `${BASE}/api/incidents?groupingFilter=CONFIRMED_GROUPS&search=${encodeURIComponent(enBaradDrain.incidentId)}`,
    { headers: op2Hdr }
  ).then((r) => r.json());
  assert(
    op2Barad.clusters.length === 0 || op2Barad.clusters.every((c) => c.departmentId === "D002"),
    "Operator D002 must not see drainage clusters belonging to another department"
  );

  // Admin checks the 3-language cluster appears once with all 3 languages
  const adminBarad = await fetch(
    `${BASE}/api/incidents?groupingFilter=CONFIRMED_GROUPS&search=${encodeURIComponent(enBaradDrain.incidentId)}`,
    { headers: adminHdr }
  ).then((r) => r.json());
  assert(adminBarad.clusters.length === 1, "Confirmed incident must appear as 1 cluster summary");
  const cl = adminBarad.clusters[0];
  assert(cl.reportCount >= 3, `Expected >= 3 reports in cluster, got ${cl.reportCount}`);
  assert(
    ["en", "hi", "mr"].every((l) => cl.languages.includes(l)),
    `Expected en/hi/mr in cluster languages, got ${cl.languages.join(",")}`
  );

  // Language + groupingFilter on /api/grievances
  const hiGroupRows = await fetch(
    `${BASE}/api/grievances?groupingFilter=CONFIRMED_GROUPS&language=hi&search=${encodeURIComponent("बराद बाजार")}`,
    { headers: adminHdr }
  ).then((r) => r.json());
  assert(
    hiGroupRows.items.some((i) => i.grievance_id === hiBaradDrain.grievanceId) &&
      hiGroupRows.items.every((i) => i.language === "hi" && i.incident_id !== null),
    "Language + groupingFilter=CONFIRMED_GROUPS must filter accurately"
  );
  console.log("PASS: Incident Cluster API, 3-language cluster summary, and Operator department filter isolation verified");

  // 15. Admin Command Center Analytics & Operations RBAC
  for (const uid of ["USR-CITIZEN-01", "USR-OFF-D001", "USR-OFF-D001", "USR-CAT-INFRA"]) {
    const hdr = { "x-samadhan-session": JSON.stringify({ userId: uid }) };
    const opsForbidden = await fetch(`${BASE}/api/admin/operations?kind=work_orders`, { headers: hdr });
    assert(opsForbidden.status === 403, `Expected 403 GET /api/admin/operations for ${uid}, got ${opsForbidden.status}`);
  }
  const richAnalytics = await fetch(`${BASE}/api/admin/analytics?rangeMonths=12`, { headers: adminHdr }).then((r) => r.json());
  assert(
    richAnalytics.summary && richAnalytics.summary.totalGrievances > 0 && Array.isArray(richAnalytics.trends),
    "Admin analytics must include real SQLite summary and monthly trends"
  );
  const opsWo = await fetch(`${BASE}/api/admin/operations?kind=work_orders&page=1&pageSize=10`, { headers: adminHdr }).then((r) => r.json());
  assert(opsWo.ok === true && Array.isArray(opsWo.items), "Admin operations work_orders must return paginated items");
  console.log("PASS: Admin Command Center analytics, trends, and operations RBAC verified");

  // 16. Operator Removal & Department Map RBAC + Privacy Masking
  const metaCheck = await fetch(`${BASE}/api/meta`).then((r) => r.json());
  const activeOperators = (metaCheck.accounts || []).filter((a) => a.role === "DEPT_OPERATOR" && a.is_active !== 0);
  assert(activeOperators.length === 0, `Expected 0 active DEPT_OPERATOR accounts, found ${activeOperators.length}`);

  const citizenMapRes = await fetch(`${BASE}/api/staff/map`, {
    headers: { "x-samadhan-session": JSON.stringify({ userId: "USR-CITIZEN-01" }) },
  });
  assert(citizenMapRes.status === 403, `Expected 403 GET /api/staff/map for CITIZEN, got ${citizenMapRes.status}`);

  const d001Map = await fetch(`${BASE}/api/staff/map`, {
    headers: { "x-samadhan-session": JSON.stringify({ userId: "USR-OFF-D001" }) },
  }).then((r) => r.json());
  assert(d001Map.ok === true && typeof d001Map.precisionNotice === "string" && Array.isArray(d001Map.talukas), "D001 map payload must include precisionNotice and talukas");
  const d001Cases = d001Map.talukas.flatMap((t) => t.cases || []);
  assert(
    d001Cases.every((c) => c.department_id === "D001"),
    "Department Officer map must only include cases assigned to their department (D001)"
  );

  const safetyMap = await fetch(`${BASE}/api/staff/map`, {
    headers: { "x-samadhan-session": JSON.stringify({ userId: "USR-CAT-SAFETY" }) },
  }).then((r) => r.json());
  const safetyCases = (safetyMap.talukas || []).flatMap((t) => t.cases || []);
  const sensitiveMapCase = safetyCases.find((c) => c.sensitive || c.identity_hiding);
  assert(
    !sensitiveMapCase || sensitiveMapCase.locality === "Protected Locality (Taluka-level only)",
    `Sensitive/identity-hidden map cases must mask locality, got ${sensitiveMapCase?.locality}`
  );
  console.log("PASS: Zero active DEPT_OPERATOR accounts & Department Map RBAC/privacy masking verified");

  // 17. Admin Portal Profile, Global Search, Privacy-Safe CSV Export & System Audit
  const offProfileRes = await fetch(`${BASE}/api/admin/profile`, {
    headers: { "x-samadhan-session": JSON.stringify({ userId: "USR-OFF-D001" }) },
  });
  assert(offProfileRes.status === 403, `Expected 403 GET /api/admin/profile for DEPT_OFFICER, got ${offProfileRes.status}`);

  const adminProfileGet = await fetch(`${BASE}/api/admin/profile`, { headers: adminHdr }).then((r) => r.json());
  assert(adminProfileGet.ok === true && adminProfileGet.profile?.user_id === "USR-ADMIN-01", "Admin profile GET must return USR-ADMIN-01");

  const crossProfilePatch = await fetch(`${BASE}/api/admin/profile`, {
    method: "PATCH",
    headers: { ...adminHdr, "Content-Type": "application/json" },
    body: JSON.stringify({ userId: "USR-OFF-D001", full_name: "Tamper", preferred_language: "en" }),
  });
  assert(crossProfilePatch.status === 403, `Expected 403 for editing another userId, got ${crossProfilePatch.status}`);

  const validProfilePatch = await fetch(`${BASE}/api/admin/profile`, {
    method: "PATCH",
    headers: { ...adminHdr, "Content-Type": "application/json" },
    body: JSON.stringify({ full_name: "System Administrator (Verified)", preferred_language: "hi" }),
  }).then((r) => r.json());
  assert(validProfilePatch.ok === true && validProfilePatch.profile?.preferred_language === "hi", "Admin profile PATCH must persist preferred_language");

  // Restore Admin profile cleanly
  await fetch(`${BASE}/api/admin/profile`, {
    method: "PATCH",
    headers: { ...adminHdr, "Content-Type": "application/json" },
    body: JSON.stringify({ full_name: "System Administrator (Demo)", preferred_language: "en" }),
  });

  const sysAuditRes = await fetch(`${BASE}/api/admin/operations?kind=system_audit&page=1&pageSize=10`, { headers: adminHdr }).then((r) => r.json());
  assert(
    sysAuditRes.ok === true && sysAuditRes.items.some((e) => e.action === "UPDATE_ADMIN_PROFILE"),
    "System audit must record UPDATE_ADMIN_PROFILE"
  );

  const searchForbidden = await fetch(`${BASE}/api/admin/search?q=Nanded`, {
    headers: { "x-samadhan-session": JSON.stringify({ userId: "USR-OFF-D001" }) },
  });
  assert(searchForbidden.status === 403, `Expected 403 GET /api/admin/search for non-Admin, got ${searchForbidden.status}`);

  const adminSearch = await fetch(`${BASE}/api/admin/search?q=Nanded`, { headers: adminHdr }).then((r) => r.json());
  assert(adminSearch.ok === true && Array.isArray(adminSearch.grievances), "Admin global search must return structured results");

  const exportRes = await fetch(`${BASE}/api/admin/export?quarantined=false`, { headers: adminHdr });
  assert(exportRes.status === 200 && (exportRes.headers.get("content-type") || "").includes("text/csv"), "Admin export must return CSV");

  const auditPaginated = await fetch(`${BASE}/api/admin/operations?kind=audit&page=1&pageSize=10`, { headers: adminHdr }).then((r) => r.json());
  assert(auditPaginated.ok === true && Array.isArray(auditPaginated.items), "Paginated grievance audit must return items");

  console.log("PASS: Admin Profile persistence/ownership, Global Search, CSV Export & System Audit verified");

  // 18. Officer Supervision (Read-Only + Audited), SLA Centre & Executive KPIs
  const supForbidden = await fetch(`${BASE}/api/admin/supervision`, {
    headers: { "x-samadhan-session": JSON.stringify({ userId: "USR-OFF-D001" }) },
  });
  assert(supForbidden.status === 403, `Expected 403 GET /api/admin/supervision for non-Admin, got ${supForbidden.status}`);

  const supList = await fetch(`${BASE}/api/admin/supervision`, { headers: adminHdr }).then((r) => r.json());
  assert(supList.ok === true && Array.isArray(supList.officers) && supList.officers.length >= 4, "Supervision must list registered officers");

  const supView = await fetch(`${BASE}/api/admin/supervision?officerId=USR-OFF-D001`, { headers: adminHdr }).then((r) => r.json());
  assert(supView.ok === true && supView.supervisoryMode === "READ_ONLY" && supView.officer?.user_id === "USR-OFF-D001", "Supervisory view must open in READ_ONLY mode");

  await fetch(`${BASE}/api/admin/supervision`, {
    method: "POST",
    headers: { ...adminHdr, "Content-Type": "application/json" },
    body: JSON.stringify({ action: "EXIT_SUPERVISORY_VIEW", officerId: "USR-OFF-D001" }),
  });

  const supAudit = await fetch(`${BASE}/api/admin/operations?kind=system_audit&page=1&pageSize=10`, { headers: adminHdr }).then((r) => r.json());
  assert(
    supAudit.items.some((e) => e.action === "SUPERVISORY_VIEW_OPENED" && e.target_id === "USR-OFF-D001"),
    "Supervisory view open must be recorded in system_audit_events"
  );

  const slaRes = await fetch(`${BASE}/api/admin/sla`, { headers: adminHdr }).then((r) => r.json());
  assert(slaRes.ok === true && Array.isArray(slaRes.breached) && Array.isArray(slaRes.deptCompliance), "SLA Centre API must return breached & deptCompliance");

  assert(
    typeof richAnalytics.summary.resolutionRatePct === "number" && Array.isArray(richAnalytics.byPriority),
    "Executive analytics must include resolutionRatePct and byPriority"
  );
  console.log("PASS: Officer Supervision (read-only + audited), SLA Centre & Executive KPIs verified");

  // 19. Cross-Role Portal Supervision, Password Reset, Requests/Comms Privacy & Incident Group Integrity
  const supStartForbidden = await fetch(`${BASE}/api/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-samadhan-session": JSON.stringify({ userId: "USR-OFF-D001" }) },
    body: JSON.stringify({ action: "START_SUPERVISORY", targetUserId: "USR-CAT-INFRA" }),
  });
  assert(supStartForbidden.status === 403, `Expected 403 START_SUPERVISORY for non-Admin, got ${supStartForbidden.status}`);

  const supStartRes = await fetch(`${BASE}/api/session`, {
    method: "POST",
    headers: { ...adminHdr, "Content-Type": "application/json" },
    body: JSON.stringify({ action: "START_SUPERVISORY", targetUserId: "USR-OFF-D001" }),
  });
  assert(supStartRes.status === 200, `Expected 200 START_SUPERVISORY for Admin, got ${supStartRes.status}`);
  const supCookie = supStartRes.headers.get("set-cookie") || "";
  assert(supCookie.includes("supervisoryTargetUserId"), "Supervisory cookie must encode supervisoryTargetUserId");

  // Mutating grievance under supervisory cookie must fail with 403 (read-only)
  const supMutate = await fetch(`${BASE}/api/grievances/GRV-00001`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", cookie: supCookie.split(";")[0] },
    body: JSON.stringify({ action: "ACCEPT_CASE" }),
  });
  assert(supMutate.status === 403, `Expected 403 mutation under read-only supervisory mode, got ${supMutate.status}`);

  await fetch(`${BASE}/api/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie: supCookie.split(";")[0] },
    body: JSON.stringify({ action: "EXIT_SUPERVISORY" }),
  });

  // Password reset (Admin-only, one-time token, never exposes existing password)
  const pwdForbidden = await fetch(`${BASE}/api/admin/officers/reset-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-samadhan-session": JSON.stringify({ userId: "USR-OFF-D001" }) },
    body: JSON.stringify({ userId: "USR-OFF-D002" }),
  });
  assert(pwdForbidden.status === 403, `Expected 403 password reset for non-Admin, got ${pwdForbidden.status}`);

  const pwdReset = await fetch(`${BASE}/api/admin/officers/reset-password`, {
    method: "POST",
    headers: { ...adminHdr, "Content-Type": "application/json" },
    body: JSON.stringify({ userId: "USR-OFF-D001" }),
  }).then((r) => r.json());
  assert(pwdReset.ok === true && String(pwdReset.oneTimeResetCode).startsWith("RST-"), "Admin password reset must return one-time RST- code");

  // Shared Request Engine + Privacy
  const d001Hdr = { "x-samadhan-session": JSON.stringify({ userId: "USR-OFF-D001" }) };
  const d002Hdr = { "x-samadhan-session": JSON.stringify({ userId: "USR-OFF-D002" }) };
  const catInfraHdr = { "x-samadhan-session": JSON.stringify({ userId: "USR-CAT-INFRA" }) };

  const reqCreate = await fetch(`${BASE}/api/requests`, {
    method: "POST",
    headers: { ...d001Hdr, "Content-Type": "application/json" },
    body: JSON.stringify({
      subject: "Need policy clarification on road repair",
      description: "Please confirm escalation SLA for Mukhed road repair.",
      category: "Complaint Clarification",
      recipientUserId: "USR-CAT-INFRA",
      priority: "HIGH",
    }),
  }).then((r) => r.json());
  assert(reqCreate.ok === true && String(reqCreate.requestId).startsWith("REQ-"), "Dept Officer -> Category Officer request must succeed");

  const reqPrivacy = await fetch(`${BASE}/api/requests/${reqCreate.requestId}`, { headers: d002Hdr });
  assert(reqPrivacy.status === 403, `Unrelated officer D002 must get 403 on private request, got ${reqPrivacy.status}`);

  const reqReply = await fetch(`${BASE}/api/requests/${reqCreate.requestId}`, {
    method: "PATCH",
    headers: { ...catInfraHdr, "Content-Type": "application/json" },
    body: JSON.stringify({ replyText: "Confirmed, escalate if overdue.", status: "Accepted" }),
  }).then((r) => r.json());
  assert(reqReply.ok === true && reqReply.request?.status === "Accepted", "Category Officer reply must update request status");

  // Official Communications (Admin announcement vs non-Admin restriction)
  const annForbidden = await fetch(`${BASE}/api/communications`, {
    method: "POST",
    headers: { ...d001Hdr, "Content-Type": "application/json" },
    body: JSON.stringify({ commType: "ANNOUNCEMENT", subject: "Unauthorized", body: "Should fail" }),
  });
  assert(annForbidden.status === 403, `Non-Admin announcement must return 403, got ${annForbidden.status}`);

  const annOk = await fetch(`${BASE}/api/communications`, {
    method: "POST",
    headers: { ...adminHdr, "Content-Type": "application/json" },
    body: JSON.stringify({ commType: "ANNOUNCEMENT", subject: "Hackathon Demo Notice", body: "All officers review SLA queue." }),
  }).then((r) => r.json());
  assert(annOk.ok === true && String(annOk.commId).startsWith("COM-"), "Admin announcement must succeed");

  // Incident Groups integrity: confirmed groups must have >= 2 distinct members
  const incGroups = await fetch(`${BASE}/api/incidents?groupingFilter=CONFIRMED_GROUPS&page=1&pageSize=10`, { headers: adminHdr }).then((r) => r.json());
  assert(
    (incGroups.clusters || []).every((c) => c.reportCount >= 2),
    "Confirmed incident groups must have >= 2 related reports"
  );
  console.log("PASS: Cross-Role Portal Supervision, Password Reset, Requests/Comms Privacy & Incident Group Integrity verified");

  // 20. Dynamic Dependent Recipients & Citizen User Management (Verification, Flagging, Suspension)
  const d001Rec = await fetch(`${BASE}/api/comms/recipients?mode=request&role=DEPT_OFFICER&departmentId=D001`, { headers: adminHdr }).then((r) => r.json());
  assert(
    d001Rec.ok === true && d001Rec.recipients.some((r) => r.user_id === "USR-OFF-D001") && !d001Rec.recipients.some((r) => r.user_id === "USR-OFF-D002"),
    "Dynamic recipients for D001 must include USR-OFF-D001 and exclude D002"
  );
  const d002Rec = await fetch(`${BASE}/api/comms/recipients?mode=request&role=DEPT_OFFICER&departmentId=D002`, { headers: adminHdr }).then((r) => r.json());
  assert(
    d002Rec.ok === true && d002Rec.recipients.some((r) => r.user_id === "USR-OFF-D002") && !d002Rec.recipients.some((r) => r.user_id === "USR-OFF-D001"),
    "Dynamic recipients for D002 must refresh to USR-OFF-D002"
  );

  const usersForbidden = await fetch(`${BASE}/api/admin/users`, { headers: d001Hdr });
  assert(usersForbidden.status === 403, `Expected 403 GET /api/admin/users for non-Admin, got ${usersForbidden.status}`);

  const usersRes = await fetch(`${BASE}/api/admin/users`, { headers: adminHdr }).then((r) => r.json());
  assert(usersRes.ok === true && usersRes.stats?.totalCitizens >= 4 && Array.isArray(usersRes.items), "Admin users directory must list seeded citizens");

  // Reject verification without reason -> 400
  const verNoReason = await fetch(`${BASE}/api/admin/users/USR-CITIZEN-03`, {
    method: "PATCH",
    headers: { ...adminHdr, "Content-Type": "application/json" },
    body: JSON.stringify({ kind: "verification", decision: "Rejected", reason: "" }),
  });
  assert(verNoReason.status === 400, `Expected 400 when rejecting verification without reason, got ${verNoReason.status}`);

  const verApprove = await fetch(`${BASE}/api/admin/users/USR-CITIZEN-02`, {
    method: "PATCH",
    headers: { ...adminHdr, "Content-Type": "application/json" },
    body: JSON.stringify({ kind: "verification", decision: "Verified", reason: "Demo verification approved" }),
  }).then((r) => r.json());
  assert(verApprove.ok === true && verApprove.citizen?.verification_status === "Verified", "Admin must approve citizen verification");

  // Suspend USR-CITIZEN-04 with mandatory reason -> block POST /api/grievances -> Reinstate
  const suspendRes = await fetch(`${BASE}/api/admin/users/USR-CITIZEN-04`, {
    method: "PATCH",
    headers: { ...adminHdr, "Content-Type": "application/json" },
    body: JSON.stringify({
      kind: "moderation",
      action: "SUSPEND",
      suspensionType: "Temporary",
      durationDays: 7,
      reason: "Repeated duplicate spam submissions (E2E test)",
    }),
  }).then((r) => r.json());
  assert(suspendRes.ok === true && suspendRes.citizen?.account_status === "Suspended", "Admin must suspend citizen with reason");

  const suspendedSubmit = await fetch(`${BASE}/api/grievances`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-samadhan-session": JSON.stringify({ userId: "USR-CITIZEN-04" }) },
    body: JSON.stringify({
      complaintText: "Testing suspended submission block in Mukhed",
      language: "en",
      taluka: "Mukhed",
      locality: "Barad",
      confirmed: true,
    }),
  });
  assert(suspendedSubmit.status === 403, `Expected 403 for suspended citizen submitting complaint, got ${suspendedSubmit.status}`);

  const reinstateRes = await fetch(`${BASE}/api/admin/users/USR-CITIZEN-04`, {
    method: "PATCH",
    headers: { ...adminHdr, "Content-Type": "application/json" },
    body: JSON.stringify({
      kind: "moderation",
      action: "REINSTATE",
      reason: "Reinstated after E2E verification",
    }),
  }).then((r) => r.json());
  assert(reinstateRes.ok === true && reinstateRes.citizen?.account_status === "Active", "Admin must reinstate citizen");

  console.log("PASS: Dynamic Dependent Recipients & Citizen User Management (Verification, Suspension, Reinstatement) verified");

  // 21. Grievance Sorting, Overdue Filter & Admin Bulk Actions
  const oldestRes = await fetch(`${BASE}/api/grievances?page=1&pageSize=5&sort=oldest`, {
    headers: adminHdr,
  });
  assert(oldestRes.status === 200, "Admin sort=oldest should return 200");
  const oldestData = await oldestRes.json();
  assert(Array.isArray(oldestData.items) && oldestData.items.length > 0, "sort=oldest must return items");
  assert(
    typeof oldestData.kpi?.inProgress === "number" &&
      typeof oldestData.kpi?.overdue === "number" &&
      typeof oldestData.kpi?.disputed === "number",
    "Expanded KPI counts (inProgress, overdue, disputed) must be returned"
  );

  const overdueRes = await fetch(`${BASE}/api/grievances?page=1&pageSize=5&overdueOnly=true&sort=overdue_first`, {
    headers: adminHdr,
  });
  assert(overdueRes.status === 200, "Admin overdueOnly=true&sort=overdue_first should return 200");

  const targetBulkId = oldestData.items[0].grievance_id;
  const origPriority = oldestData.items[0].priority;

  const nonAdminBulk = await fetch(`${BASE}/api/grievances/bulk`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-samadhan-session": JSON.stringify({ userId: "USR-OFF-D001" }) },
    body: JSON.stringify({
      grievanceIds: [targetBulkId],
      action: "SET_PRIORITY",
      priority: "HIGH",
      reason: "Unauthorized test",
    }),
  });
  assert(nonAdminBulk.status === 403, `Expected 403 for non-Admin bulk action, got ${nonAdminBulk.status}`);

  const noReasonBulk = await fetch(`${BASE}/api/grievances/bulk`, {
    method: "POST",
    headers: { ...adminHdr, "Content-Type": "application/json" },
    body: JSON.stringify({
      grievanceIds: [targetBulkId],
      action: "SET_PRIORITY",
      priority: "HIGH",
      reason: "  ",
    }),
  });
  assert(noReasonBulk.status === 400, `Expected 400 for bulk action without reason, got ${noReasonBulk.status}`);

  const adminBulkOk = await fetch(`${BASE}/api/grievances/bulk`, {
    method: "POST",
    headers: { ...adminHdr, "Content-Type": "application/json" },
    body: JSON.stringify({
      grievanceIds: [targetBulkId],
      action: "SET_PRIORITY",
      priority: origPriority === "HIGH" ? "MEDIUM" : "HIGH",
      reason: "E2E bulk priority verification",
    }),
  });
  assert(adminBulkOk.status === 200, `Expected 200 for Admin bulk action, got ${adminBulkOk.status}`);
  const bulkJson = await adminBulkOk.json();
  assert(bulkJson.ok === true && bulkJson.updatedCount === 1, "Bulk action should update 1 grievance");

  // Restore original priority
  await fetch(`${BASE}/api/grievances/bulk`, {
    method: "POST",
    headers: { ...adminHdr, "Content-Type": "application/json" },
    body: JSON.stringify({
      grievanceIds: [targetBulkId],
      action: "SET_PRIORITY",
      priority: origPriority,
      reason: "E2E restore original priority",
    }),
  });
  console.log("PASS: Grievance Sorting, Overdue Filter & Admin Bulk Actions verified");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
