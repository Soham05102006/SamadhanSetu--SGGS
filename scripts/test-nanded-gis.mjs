import assert from "node:assert/strict";

const BASE = process.env.TEST_BASE_URL || "http://127.0.0.1:3000";

async function api(path, opts = {}) {
  const t0 = performance.now();
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(opts.headers || {}),
    },
  });
  const ms = Math.round(performance.now() - t0);
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // ignore
  }
  return { status: res.status, json, text, headers: res.headers, ms };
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
  const deptOfficerCookie = await loginAs("USR-OFF-D002");

  console.log("1. Rejecting coordinates outside Nanded-Waghala municipal boundary...");
  const outside = await api("/api/grievances", {
    method: "POST",
    headers: { Cookie: citizenCookie },
    body: JSON.stringify({
      complaintText: "Broken water pipe in outside area test",
      language: "en",
      taluka: "Nanded",
      locality: "Pune Road",
      lat: 18.5204,
      lng: 73.8567,
      confirmed: true,
    }),
  });
  assert.equal(outside.status, 400, `Expected 400 for outside coords, got ${outside.status}`);

  console.log("2. Creating geolocated complaint inside Vazirabad, Nanded...");
  const inside = await api("/api/grievances", {
    method: "POST",
    headers: { Cookie: citizenCookie },
    body: JSON.stringify({
      complaintText: "No water supply near Vazirabad Chowk, Nanded for 2 days",
      language: "en",
      taluka: "Nanded",
      locality: "Vazirabad Chowk",
      categoryId: "C005",
      lat: 19.152,
      lng: 77.311,
      resolvedAddress: "Vazirabad Chowk, Nanded",
      locationMethod: "MAP_PIN",
      confirmed: true,
    }),
  });
  assert.equal(inside.status, 201, `Create geolocated grievance failed: ${inside.text}`);
  const gid = inside.json.grievanceId;
  assert.ok(gid);

  console.log("3. Verifying coordinates & ward persisted in grievance detail...");
  const detail = await api(`/api/grievances/${encodeURIComponent(gid)}`, {
    headers: { Cookie: adminCookie },
  });
  assert.equal(detail.status, 200);
  assert.equal(detail.json.grievance.latitude, 19.152);
  assert.equal(detail.json.grievance.longitude, 77.311);
  assert.equal(detail.json.grievance.ward_name, "Vazirabad & Shivaji Nagar");

  console.log("4. Verifying synchronized bbox map across Admin, Grievance Officer, and Dept Officer...");
  const bbox = "77.245,19.085,77.395,19.225";
  const adminMap = await api(`/api/staff/map?bbox=${bbox}`, { headers: { Cookie: adminCookie } });
  const catMap = await api(`/api/staff/map?bbox=${bbox}`, { headers: { Cookie: catOfficerCookie } });
  const deptMap = await api(`/api/staff/map?bbox=${bbox}`, { headers: { Cookie: deptOfficerCookie } });

  assert.equal(adminMap.status, 200);
  assert.equal(catMap.status, 200);
  assert.equal(deptMap.status, 200);

  const adminMarker = adminMap.json.mapMarkers.find((m) => m.grievance_id === gid);
  assert.ok(adminMarker, "Admin map should include geolocated complaint");
  assert.equal(adminMarker.approximate_lat, 19.152);
  assert.equal(adminMarker.approximate_lng, 77.311);
  assert.equal(adminMarker.location_precision, "VERIFIED_GPS");

  const deptMarker = deptMap.json.mapMarkers.find((m) => m.grievance_id === gid);
  assert.ok(deptMarker, "D002 Dept Officer map should include the same geolocated complaint");
  assert.equal(deptMarker.approximate_lat, 19.152);
  assert.equal(deptMarker.approximate_lng, 77.311);

  console.log("5. Verifying unmapped complaints are counted without fake coordinates...");
  const fullAdminMap = await api("/api/staff/map", { headers: { Cookie: adminCookie } });
  assert.equal(fullAdminMap.status, 200);
  assert.ok(
    fullAdminMap.json.summary.unmappedCount > 0,
    "Legacy complaints without coordinates should be counted in unmappedCount"
  );
  console.log(
    `Map API timings: admin bbox=${adminMap.ms}ms, cat bbox=${catMap.ms}ms, dept bbox=${deptMap.ms}ms, full=${fullAdminMap.ms}ms`
  );
  console.log("PASS: All Nanded-Waghala GIS Map & Location tests passed!");
}

run().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
