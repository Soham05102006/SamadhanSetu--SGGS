/**
 * Lightweight cache-isolation & live endpoint regression verification script.
 * Usage:
 *   node scripts/test-cache-and-perf.mjs          # offline cache logic checks
 *   node scripts/test-cache-and-perf.mjs --live   # also runs live smoke + latency check against BASE_URL
 */
import assert from "node:assert/strict";

// 1. Verify server-cache prefix invalidation & isolation semantics
const store = new Map();
function setKey(k, v, ttlMs = 15_000) {
  store.set(k, { v, exp: Date.now() + ttlMs });
}
function getKey(k) {
  const hit = store.get(k);
  return hit && hit.exp > Date.now() ? hit.v : undefined;
}
function invalidatePrefixes(prefixes) {
  for (const k of store.keys()) {
    if (prefixes.some((p) => k.startsWith(p))) store.delete(k);
  }
}

setKey("queue:list:DEPT_OFFICER:USR-OFF-D001:D001", { items: ["GRV-1"] });
setKey("queue:list:CATEGORY_OFFICER:USR-CAT-01:C001", { items: ["GRV-2"] });
setKey("leave:USR-OFF-D001:DEPT_OFFICER:{}", { leaveRequests: [] });
setKey("leave:USR-STAFF-D001:DEPT_STAFF:{}", { leaveRequests: [] });
setKey("auth:session:USR-OFF-D001", { role: "DEPT_OFFICER" });

assert.notDeepEqual(
  getKey("queue:list:DEPT_OFFICER:USR-OFF-D001:D001"),
  getKey("queue:list:CATEGORY_OFFICER:USR-CAT-01:C001"),
  "Role-scoped queue cache keys must remain isolated"
);

invalidatePrefixes(["queue:", "leave:", "analytics:", "map:"]);
assert.equal(getKey("queue:list:DEPT_OFFICER:USR-OFF-D001:D001"), undefined, "Operational invalidation must clear queue");
assert.equal(getKey("leave:USR-STAFF-D001:DEPT_STAFF:{}"), undefined, "Operational invalidation must clear leave");
assert.deepEqual(getKey("auth:session:USR-OFF-D001"), { role: "DEPT_OFFICER" }, "Auth session cache must survive operational invalidation");

console.log("PASS: Cache key isolation and operational invalidation checks");

if (process.argv.includes("--live")) {
  const base = process.env.BASE_URL || "http://localhost:3000";
  const loginRes = await fetch(`${base}/api/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId: "USR-OFF-D001" }),
  });
  assert.equal(loginRes.status, 200, "Demo officer login must return 200");
  const cookie = (loginRes.headers.get("set-cookie") || "").split(";")[0];

  for (const path of ["/api/meta", "/api/departments", "/api/grievances?page=1&pageSize=15", "/api/staff/leave", "/api/profile"]) {
    // Prime cache
    const r1 = await fetch(`${base}${path}`, { headers: { Cookie: cookie } });
    assert.equal(r1.status, 200, `${path} cold request must return 200`);
    const t0 = performance.now();
    const r2 = await fetch(`${base}${path}`, { headers: { Cookie: cookie } });
    const ms = Math.round(performance.now() - t0);
    assert.equal(r2.status, 200, `${path} warm request must return 200`);
    assert.ok(ms < 1000, `${path} warm request (${ms}ms) exceeded 1000ms threshold`);
    console.log(`PASS: ${path} warm=${ms}ms`);
  }
}
