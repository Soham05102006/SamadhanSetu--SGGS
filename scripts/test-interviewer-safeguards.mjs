import assert from "node:assert/strict";

const BASE = process.env.TEST_BASE_URL || "http://127.0.0.1:3098";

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
  return { status: res.status, headers: res.headers, json, text };
}

async function loginCitizen(userId) {
  const res = await api("/api/session", {
    method: "POST",
    body: JSON.stringify({ userId }),
  });
  assert.equal(res.status, 200, `Login failed for ${userId}: ${res.text}`);
  const setCookie = res.headers.get("set-cookie") || "";
  const match = setCookie.match(/samadhan_session=[^;]+/);
  assert.ok(match, `Missing samadhan_session cookie for ${userId}`);
  return match[0];
}

async function run() {
  console.log("1. Testing English single-shot multi-slot extraction & confirmation...");
  const c1Cookie = await loginCitizen("USR-CITIZEN-01");
  const c2Cookie = await loginCitizen("USR-CITIZEN-02");

  const startEn = await api("/api/interviewer/session", {
    method: "POST",
    headers: { Cookie: c1Cookie },
    body: JSON.stringify({ action: "START", language: "en" }),
  });
  assert.equal(startEn.status, 201);
  const sEn = startEn.json.state;
  assert.equal(sEn.status, "ACTIVE");

  const turnEn = await api("/api/interviewer/session", {
    method: "POST",
    headers: { Cookie: c1Cookie },
    body: JSON.stringify({
      action: "TURN",
      sessionId: sEn.sessionId,
      messageId: "msg-en-1",
      citizenText: "There is no water supply in Vazirabad, Nanded for three days.",
      language: "en",
    }),
  });
  assert.equal(turnEn.status, 200);
  const stEn = turnEn.json.state;
  assert.equal(stEn.slots.taluka, "Nanded");
  assert.equal(stEn.slots.locality, "Vazirabad");
  assert.match(stEn.slots.duration, /three days/i);
  assert.equal(stEn.status, "AWAITING_CONFIRMATION", `Expected AWAITING_CONFIRMATION, got ${stEn.status} (${stEn.currentQuestionKey})`);

  console.log("2. Testing duplicate messageId idempotency...");
  const dupTurn = await api("/api/interviewer/session", {
    method: "POST",
    headers: { Cookie: c1Cookie },
    body: JSON.stringify({
      action: "TURN",
      sessionId: sEn.sessionId,
      messageId: "msg-en-1",
      citizenText: "There is no water supply in Vazirabad, Nanded for three days.",
      language: "en",
    }),
  });
  assert.equal(dupTurn.status, 200);
  assert.equal(dupTurn.json.state.messages.length, stEn.messages.length);
  assert.equal(dupTurn.json.state.version, stEn.version);

  console.log("3. Testing repeated confirmation creates exactly one complaint & locks session...");
  const sub1 = await api("/api/interviewer/session", {
    method: "POST",
    headers: { Cookie: c1Cookie },
    body: JSON.stringify({
      action: "SUBMIT",
      sessionId: sEn.sessionId,
      complaintText: stEn.slots.description,
      taluka: stEn.slots.taluka,
      locality: stEn.slots.locality,
    }),
  });
  assert.equal(sub1.status, 201, `First submit failed: ${sub1.text}`);
  assert.equal(sub1.json.duplicatePrevented, false);
  const createdGid = sub1.json.grievanceId;
  assert.ok(createdGid);

  const sub2 = await api("/api/interviewer/session", {
    method: "POST",
    headers: { Cookie: c1Cookie },
    body: JSON.stringify({
      action: "SUBMIT",
      sessionId: sEn.sessionId,
      complaintText: stEn.slots.description,
      taluka: stEn.slots.taluka,
      locality: stEn.slots.locality,
    }),
  });
  assert.equal(sub2.status, 200);
  assert.equal(sub2.json.duplicatePrevented, true);
  assert.equal(sub2.json.grievanceId, createdGid);

  const lockedTurn = await api("/api/interviewer/session", {
    method: "POST",
    headers: { Cookie: c1Cookie },
    body: JSON.stringify({
      action: "TURN",
      sessionId: sEn.sessionId,
      messageId: "msg-after-submit",
      citizenText: "Actually add more",
      language: "en",
    }),
  });
  assert.equal(lockedTurn.status, 409);

  console.log("4. Testing unauthorized cross-citizen access (403) & two-tab isolation...");
  const unauthRead = await api(`/api/interviewer/session?sessionId=${encodeURIComponent(sEn.sessionId)}`, {
    headers: { Cookie: c2Cookie },
  });
  assert.equal(unauthRead.status, 403);

  const unauthWrite = await api("/api/interviewer/session", {
    method: "POST",
    headers: { Cookie: c2Cookie },
    body: JSON.stringify({
      action: "TURN",
      sessionId: sEn.sessionId,
      messageId: "msg-hijack",
      citizenText: "Hijack attempt",
    }),
  });
  assert.equal(unauthWrite.status, 403);

  // Two tabs for citizen 1 with separate sessions
  const tabA = (await api("/api/interviewer/session", {
    method: "POST",
    headers: { Cookie: c1Cookie },
    body: JSON.stringify({ action: "START", language: "hi" }),
  })).json.state;
  const tabB = (await api("/api/interviewer/session", {
    method: "POST",
    headers: { Cookie: c1Cookie },
    body: JSON.stringify({ action: "START", language: "mr" }),
  })).json.state;
  assert.notEqual(tabA.sessionId, tabB.sessionId);

  console.log("5. Testing Hindi interview, conflict clarification, & cancel lifecycle...");
  const hiTurn1 = await api("/api/interviewer/session", {
    method: "POST",
    headers: { Cookie: c1Cookie },
    body: JSON.stringify({
      action: "TURN",
      sessionId: tabA.sessionId,
      messageId: "hi-1",
      citizenText: "नांदेड़ में 3 दिनों से पानी नहीं आ रहा है।",
      language: "hi",
    }),
  });
  assert.equal(hiTurn1.status, 200);
  assert.equal(hiTurn1.json.state.language, "hi");
  assert.equal(hiTurn1.json.state.slots.taluka, "Nanded");
  assert.match(hiTurn1.json.state.slots.duration, /3/);

  // Conflicting duration without explicit correction keyword triggers AWAITING_CLARIFICATION
  const hiConflict = await api("/api/interviewer/session", {
    method: "POST",
    headers: { Cookie: c1Cookie },
    body: JSON.stringify({
      action: "TURN",
      sessionId: tabA.sessionId,
      messageId: "hi-2",
      citizenText: "यह समस्या 10 दिनों से है।",
      language: "hi",
    }),
  });
  assert.equal(hiConflict.status, 200);
  assert.equal(hiConflict.json.state.status, "AWAITING_CLARIFICATION");

  const hiResolve = await api("/api/interviewer/session", {
    method: "POST",
    headers: { Cookie: c1Cookie },
    body: JSON.stringify({
      action: "TURN",
      sessionId: tabA.sessionId,
      messageId: "hi-3",
      citizenText: "10 दिनों से",
      language: "hi",
    }),
  });
  assert.equal(hiResolve.status, 200);
  assert.match(hiResolve.json.state.slots.duration, /10/);

  console.log("6. Testing Marathi interview & cancellation...");
  const mrTurn1 = await api("/api/interviewer/session", {
    method: "POST",
    headers: { Cookie: c1Cookie },
    body: JSON.stringify({
      action: "TURN",
      sessionId: tabB.sessionId,
      messageId: "mr-1",
      citizenText: "वजीराबाद, नांदेड येथे ३ दिवस झाले पाणी येत नाही.",
      language: "mr",
    }),
  });
  assert.equal(mrTurn1.status, 200);
  assert.equal(mrTurn1.json.state.language, "mr");
  assert.equal(mrTurn1.json.state.slots.taluka, "Nanded");

  const cancelRes = await api("/api/interviewer/session", {
    method: "POST",
    headers: { Cookie: c1Cookie },
    body: JSON.stringify({ action: "CANCEL", sessionId: tabB.sessionId }),
  });
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.json.state.status, "CANCELLED");

  const cancelledTurn = await api("/api/interviewer/session", {
    method: "POST",
    headers: { Cookie: c1Cookie },
    body: JSON.stringify({
      action: "TURN",
      sessionId: tabB.sessionId,
      messageId: "mr-after-cancel",
      citizenText: "Hello",
      language: "mr",
    }),
  });
  assert.equal(cancelledTurn.status, 409);

  console.log("PASS: All AI Virtual Interviewer & safeguard tests passed!");
}

run().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
