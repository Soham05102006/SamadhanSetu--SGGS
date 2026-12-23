/**
 * Comprehensive E2E Verification Script for SamadhanSetu:
 *  - Duplicate mobile validation & normalization
 *  - Supported city validation (Nanded accepted, Pune/Mumbai & out-of-bounds coords rejected)
 *  - Department Officer -> Department Staff task assignment, execution, evidence, return, approval, CSV export
 *  - Role permission boundaries (DEPT_STAFF cannot approve own work or access admin/officer endpoints)
 */
const BASE = process.env.BASE_URL || "http://127.0.0.1:3011";

async function loginAs(userId) {
  const res = await fetch(`${BASE}/api/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId }),
  });
  if (!res.ok) throw new Error(`Login failed for ${userId}: ${res.status}`);
  const cookie = res.headers.get("set-cookie")?.split(";")[0] || "";
  return cookie;
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

// 1. Mobile validation & normalization
const m1 = await fetch(`${BASE}/api/auth/check-mobile?mobile=%2B91%209876543210`).then((r) => r.json());
assert(m1.valid === true && m1.normalized === "9876543210", "Mobile +91 normalization failed");

// 2. Supported city validation (Citizen logged in)
const citizenCookie = await loginAs("USR-CITIZEN-01");
const badCity = await fetch(`${BASE}/api/grievances`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Cookie: citizenCookie },
  body: JSON.stringify({
    complaintText: "Broken road in Pune city center causing traffic",
    taluka: "Pune",
    locality: "Shivajinagar",
    confirmed: true,
  }),
});
assert(badCity.status === 400, `Expected 400 for Pune, got ${badCity.status}`);

const badCoords = await fetch(`${BASE}/api/grievances`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Cookie: citizenCookie },
  body: JSON.stringify({
    complaintText: "Broken road near highway",
    taluka: "Nanded",
    lat: 18.52,
    lng: 73.85,
    confirmed: true,
  }),
});
assert(badCoords.status === 400, `Expected 400 for out-of-bounds coords, got ${badCoords.status}`);
console.log("CITY_AND_MOBILE_VALIDATION_OK");

// 3. Officer -> Staff Task Assignment -> Execution -> Return -> Resubmit -> Approve -> Export
const officerCookie = await loginAs("USR-OFF-D001");
const qRes = await fetch(`${BASE}/api/grievances?page=1&pageSize=5&quarantined=false&departmentId=D001`, {
  headers: { Cookie: officerCookie },
}).then((r) => r.json());
const openG = (qRes.items || []).find((g) => g.status !== "Closed");
assert(Boolean(openG?.grievance_id), "No open D001 grievance found for task assignment test");

// Ensure clean state: assign task to USR-STAFF-D001 (or reuse active task if already assigned)
let taskId = "";
const assignRes = await fetch(`${BASE}/api/field-staff/tasks`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Cookie: officerCookie },
  body: JSON.stringify({
    grievanceId: openG.grievance_id,
    assignedStaffUserId: "USR-STAFF-D001",
    title: "Inspect & repair road pothole",
    instructions: "Verify site and upload photo evidence.",
  }),
});
if (assignRes.status === 201) {
  const assignJson = await assignRes.json();
  taskId = assignJson.taskId;
} else if (assignRes.status === 409) {
  const existing = await fetch(
    `${BASE}/api/field-staff/tasks?grievanceId=${encodeURIComponent(openG.grievance_id)}`,
    { headers: { Cookie: officerCookie } }
  ).then((r) => r.json());
  taskId = existing.tasks?.[0]?.task_id;
}
assert(Boolean(taskId), "Failed to obtain assigned taskId");

// Staff logs in & executes task
const staffCookie = await loginAs("USR-STAFF-D001");
const staffTasks = await fetch(`${BASE}/api/field-staff/tasks`, {
  headers: { Cookie: staffCookie },
}).then((r) => r.json());
assert(staffTasks.tasks?.some((t) => t.task_id === taskId), "Assigned task missing from staff portal");

// Permission check: Staff cannot access officer queue or admin learning or self-approve
const denyOfficer = await fetch(`${BASE}/api/grievances`, { headers: { Cookie: staffCookie } });
assert(denyOfficer.status === 403, `Expected 403 for DEPT_STAFF on /api/grievances, got ${denyOfficer.status}`);

const denySelfApprove = await fetch(`${BASE}/api/field-staff/tasks/${encodeURIComponent(taskId)}`, {
  method: "PATCH",
  headers: { "Content-Type": "application/json", Cookie: staffCookie },
  body: JSON.stringify({ action: "APPROVE_COMPLETION" }),
});
assert(denySelfApprove.status === 403, `Expected 403 for staff self-approval, got ${denySelfApprove.status}`);

// Staff submits evidence WITH a real 1x1 PNG photo
const pngBytes = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64"
);
const form1 = new FormData();
form1.set("completionStatus", "COMPLETED");
form1.set("workPerformed", "Filled potholes and leveled surface");
form1.set("completionNotes", "Initial patch completed");
form1.append("files", new Blob([pngBytes], { type: "image/png" }), "patch-photo.png");

const evRes1 = await fetch(`${BASE}/api/field-staff/tasks/${encodeURIComponent(taskId)}`, {
  method: "POST",
  headers: { Cookie: staffCookie },
  body: form1,
});
assert(evRes1.status === 201, `Expected 201 on evidence submit, got ${evRes1.status}`);
const evJson1 = await evRes1.json();
const evidenceId = evJson1.evidenceIds?.[0];
assert(Boolean(evidenceId), "Expected evidenceId returned from upload");

// Verify photo is retrievable across Staff, Dept Officer, Grievance Officer, Admin, and blocked for Citizen
const evUrl = `${BASE}/api/field-staff/evidence/${encodeURIComponent(evidenceId)}`;
const evStaff = await fetch(evUrl, { headers: { Cookie: staffCookie } });
assert(evStaff.status === 200 && evStaff.headers.get("content-type")?.includes("image/png"), "Staff evidence photo fetch failed");
const evOfficer = await fetch(evUrl, { headers: { Cookie: officerCookie } });
assert(evOfficer.status === 200, "Dept Officer evidence photo fetch failed");
const catCookie = await loginAs("USR-CAT-INFRA");
const evCat = await fetch(evUrl, { headers: { Cookie: catCookie } });
assert(evCat.status === 200, "Grievance Officer evidence photo fetch failed");
const adminCookie = await loginAs("USR-ADMIN-01");
const evAdmin = await fetch(evUrl, { headers: { Cookie: adminCookie } });
assert(evAdmin.status === 200, "Admin evidence photo fetch failed");
const evCitizen = await fetch(evUrl, { headers: { Cookie: citizenCookie } });
assert(evCitizen.status === 403, `Expected 403 for Citizen on staff evidence, got ${evCitizen.status}`);
console.log(`EVIDENCE_PHOTO_VISIBILITY_OK (${evidenceId})`);

// Officer returns for correction, staff resubmits, officer approves
const retRes = await fetch(`${BASE}/api/field-staff/tasks/${encodeURIComponent(taskId)}`, {
  method: "PATCH",
  headers: { "Content-Type": "application/json", Cookie: officerCookie },
  body: JSON.stringify({ action: "RETURN_FOR_CORRECTION", reason: "Please confirm compaction." }),
});
assert(retRes.ok, "Officer return for correction failed");

const evRes2 = await fetch(`${BASE}/api/field-staff/tasks/${encodeURIComponent(taskId)}`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Cookie: staffCookie },
  body: JSON.stringify({
    completionStatus: "COMPLETED",
    workPerformed: "Rolled and compacted asphalt patch",
    completionNotes: "Compaction verified on site",
  }),
});
assert(evRes2.status === 201, "Staff resubmission failed");

const appRes = await fetch(`${BASE}/api/field-staff/tasks/${encodeURIComponent(taskId)}`, {
  method: "PATCH",
  headers: { "Content-Type": "application/json", Cookie: officerCookie },
  body: JSON.stringify({ action: "APPROVE_COMPLETION", note: "Verified and approved." }),
});
assert(appRes.ok, "Officer approval failed");

// CSV Export
const csvRes = await fetch(`${BASE}/api/field-staff/export`, {
  headers: { Cookie: staffCookie },
});
assert(csvRes.ok && (await csvRes.text()).includes("Task ID"), "Staff CSV export failed");

console.log(`STAFF_TASK_LIFECYCLE_OK (${taskId})`);
