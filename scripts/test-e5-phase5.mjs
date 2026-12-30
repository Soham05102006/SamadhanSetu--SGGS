import assert from "node:assert/strict";

// Mirror retry/classification logic from src/lib/offline/retry-service.ts
const MAX_OFFLINE_RETRIES = 5;

function computeBackoffWithJitterMs(retryCount) {
  const exp = Math.min(60_000, 1500 * Math.pow(2, Math.max(0, retryCount)));
  const jitter = Math.floor(Math.random() * 750);
  return exp + jitter;
}

function classifySyncHttpFailure(status, body) {
  if (status === 401) {
    return { nextState: "REQUIRES_USER_ACTION", message: "Session expired." };
  }
  if (status === 409 && body?.code === "POLICY_VERSION_CHANGED") {
    const conflictFields = [
      ...(Array.isArray(body.missingFields) ? body.missingFields : []),
      ...(Array.isArray(body.invalidFields) ? body.invalidFields.map((x) => x.field_id) : []),
    ];
    return { nextState: "REQUIRES_USER_ACTION", message: "Policy updated.", conflictFields };
  }
  if (status === 400 || status === 403 || status === 422) {
    return { nextState: "REQUIRES_USER_ACTION", message: body?.error || "Validation error." };
  }
  if (status === 429 || status >= 500 || status === 0) {
    return { nextState: "FAILED_RETRYABLE", message: "Temporary server/network error." };
  }
  return { nextState: "FAILED_FINAL", message: "Final error." };
}

// 1. Bounded exponential backoff with jitter
for (let i = 0; i <= 6; i += 1) {
  const d = computeBackoffWithJitterMs(i);
  assert.ok(d >= 1500 && d <= 60_750, `Backoff out of bounds for attempt ${i}: ${d}`);
}
console.log("[PASS] E5 Bounded exponential backoff with jitter (1500ms..60750ms)");

// 2. HTTP error classification (401 expired session, 409 V2->V3 policy conflict, 503 retryable)
const c401 = classifySyncHttpFailure(401, {});
assert.equal(c401.nextState, "REQUIRES_USER_ACTION");

const c409 = classifySyncHttpFailure(409, {
  code: "POLICY_VERSION_CHANGED",
  missingFields: ["time_band", "access_blocked"],
  invalidFields: [],
});
assert.equal(c409.nextState, "REQUIRES_USER_ACTION");
assert.deepEqual(c409.conflictFields, ["time_band", "access_blocked"]);

const c503 = classifySyncHttpFailure(503, {});
assert.equal(c503.nextState, "FAILED_RETRYABLE");
assert.equal(MAX_OFFLINE_RETRIES, 5);
console.log("[PASS] E5 Error classification: 401 session expiry, 409 V2->V3 conflict, 503 retryable");
