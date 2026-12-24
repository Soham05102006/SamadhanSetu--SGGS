import assert from "node:assert/strict";

const BASE = process.env.TEST_BASE_URL || "http://127.0.0.1:3000";

async function api(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(opts.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // ignore
  }
  return { status: res.status, json, text, headers: res.headers };
}

async function loginAs(userId) {
  const res = await api("/api/session", {
    method: "POST",
    body: JSON.stringify({ userId }),
  });
  assert.equal(res.status, 200, `Login failed for ${userId}: ${res.text}`);
  const setCookie = res.headers.get("set-cookie") || "";
  const match = setCookie.match(/samadhan_session=[^;]+/);
  assert.ok(match, `Missing cookie for ${userId}`);
  return match[0];
}

async function run() {
  const citizenCookie = await loginAs("USR-CITIZEN-01");
  const adminCookie = await loginAs("USR-ADMIN-01");
  const catOfficerCookie = await loginAs("USR-CAT-INFRA");
  const deptOfficerCookie = await loginAs("USR-OFF-D008");

  console.log("1. Testing Module 1: Citizen Email Notification Queue & Idempotency...");
  const createRes = await api("/api/grievances", {
    method: "POST",
    headers: { Cookie: citizenCookie },
    body: JSON.stringify({
      complaintText: "Broken street drainage near Shivaji Nagar Nanded",
      language: "en",
      taluka: "Nanded",
      locality: "Shivaji Nagar",
      categoryId: "C008",
      lat: 19.156,
      lng: 77.314,
      confirmed: true,
    }),
  });
  assert.equal(createRes.status, 201, `Create grievance failed: ${createRes.text}`);
  const gid = createRes.json.grievanceId;

  // Forward, assign, resolve, reopen
  await api(`/api/grievances/${gid}`, {
    method: "PATCH",
    headers: { Cookie: adminCookie },
    body: JSON.stringify({
      action: "FORWARD_TO_CATEGORY_OFFICER",
      targetDepartmentId: "D003",
      note: "Forwarded for drainage verification",
    }),
  });
  await api(`/api/grievances/${gid}`, {
    method: "PATCH",
    headers: { Cookie: adminCookie },
    body: JSON.stringify({
      action: "UPDATE_STATUS",
      newStatus: "In Progress",
      note: "Team dispatched to site",
    }),
  });
  await api(`/api/grievances/${gid}`, {
    method: "PATCH",
    headers: { Cookie: adminCookie },
    body: JSON.stringify({
      action: "RESOLVE",
      resolutionText: "Drainage cleared and repaired",
    }),
  });
  await api(`/api/grievances/${gid}`, {
    method: "PATCH",
    headers: { Cookie: citizenCookie },
    body: JSON.stringify({
      action: "CITIZEN_REOPEN",
      note: "Water still stagnating near corner",
    }),
  });

  // Give async queue microtask a moment
  await new Promise((r) => setTimeout(r, 400));

  const ntfRes = await api(`/api/admin/notifications?grievanceId=${gid}`, {
    headers: { Cookie: adminCookie },
  });
  assert.equal(ntfRes.status, 200);
  const events = ntfRes.json.items.map((i) => i.event_type);
  assert.ok(events.includes("REGISTERED"), "Missing REGISTERED notification");
  assert.ok(events.includes("ESCALATED"), "Missing ESCALATED notification");
  assert.ok(events.includes("IN_PROGRESS"), "Missing IN_PROGRESS notification");
  assert.ok(events.includes("RESOLVED"), "Missing RESOLVED notification");
  assert.ok(events.includes("REOPENED"), "Missing REOPENED notification");

  console.log("2. Testing Module 2: Secure Staff Onboarding & First-Login Lock...");
  const testEmail = `staff.test.${Date.now()}@nanded.samadhansetu.in`;
  const createStaff = await api("/api/admin/officers", {
    method: "POST",
    headers: { Cookie: adminCookie },
    body: JSON.stringify({
      fullName: "Test Onboarding Officer",
      emailDemo: testEmail,
      role: "DEPT_OFFICER",
      departmentIds: ["D001"],
    }),
  });
  assert.equal(createStaff.status, 201, `Create officer failed: ${createStaff.text}`);
  assert.equal(createStaff.json.mustChangePassword, true);
  const newUserId = createStaff.json.userId;

  // Test first-login lock middleware with a mustChangePassword session cookie
  const lockedCookie = `samadhan_session=${encodeURIComponent(
    JSON.stringify({
      userId: newUserId,
      role: "DEPT_OFFICER",
      actorName: "Test Onboarding Officer",
      departmentIds: ["D001"],
      categoryIds: [],
      mustChangePassword: true,
    })
  )}`;
  const blockedGrievances = await api("/api/grievances", {
    headers: { Cookie: lockedCookie },
  });
  assert.equal(blockedGrievances.status, 403, "Protected API must return 403 when mustChangePassword=true");
  assert.match(blockedGrievances.json.error, /MUST_CHANGE_PASSWORD/);

  console.log("3. Testing Module 3: GRV-00809 Location Pinning & Cross-Portal Map Visibility...");
  const pin809 = await api("/api/grievances/GRV-00809", {
    method: "PATCH",
    headers: { Cookie: adminCookie },
    body: JSON.stringify({
      action: "UPDATE_LOCATION",
      lat: 19.1525,
      lng: 77.3125,
      resolvedAddress: "Vazirabad, Nanded",
      locationMethod: "MAP_PIN",
    }),
  });
  assert.equal(pin809.status, 200, `Pinning GRV-00809 failed: ${pin809.text}`);
  assert.equal(pin809.json.grievance.latitude, 19.1525);
  assert.equal(pin809.json.grievance.longitude, 77.3125);

  const bbox = "77.245,19.085,77.395,19.225";
  const [adminMap, deptMap] = await Promise.all([
    api(`/api/staff/map?bbox=${bbox}`, { headers: { Cookie: adminCookie } }),
    api(`/api/staff/map?bbox=${bbox}`, { headers: { Cookie: deptOfficerCookie } }),
  ]);
  assert.equal(adminMap.status, 200);
  assert.equal(deptMap.status, 200);
  const mAdmin = adminMap.json.mapMarkers.find((m) => m.grievance_id === "GRV-00809");
  const mDept = deptMap.json.mapMarkers.find((m) => m.grievance_id === "GRV-00809");
  assert.ok(mAdmin, "GRV-00809 should appear on Admin map");
  assert.ok(mDept, "GRV-00809 should appear on D008 Dept Officer map");
  assert.equal(mAdmin.first_attachment_id, "ATT-68050E23");
  assert.equal(mAdmin.approximate_lat, 19.1525);
  assert.equal(mAdmin.approximate_lng, 77.3125);

  // Also check Category Officer map (if C016 is in USR-CAT-INFRA scope)
  const catMap = await api(`/api/staff/map?bbox=${bbox}`, { headers: { Cookie: catOfficerCookie } });
  assert.equal(catMap.status, 200);

  console.log("PASS: All Email Notification, Staff Onboarding Lock, & GRV-00809 Map tests passed!");
}

run().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
