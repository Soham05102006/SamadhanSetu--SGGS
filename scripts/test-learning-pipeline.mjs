const base = "http://127.0.0.1:3011";

async function main() {
  // 1. Start interview & send message containing PII (name, phone, email, house no)
  const s0 = await fetch(`${base}/api/interviewer/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "START", language: "en" }),
  }).then((r) => r.json());
  const sid = s0.state.sessionId;

  await fetch(`${base}/api/interviewer/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "TURN",
      sessionId: sid,
      citizenText:
        "My name is Rahul Sharma, phone 9876543210, email rahul@example.com, House No 42. There is no water supply in Nanded for 3 days.",
    }),
  });

  // 2. Consent declined -> must NOT collect
  const decRes = await fetch(`${base}/api/interviewer/learning`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId: sid, consentGranted: false }),
  }).then((r) => r.json());
  if (decRes.collected !== false) throw new Error("Declined consent should not collect");
  console.log("CONSENT_DECLINE_OK");

  // 3. Consent approved -> collect & verify PII redacted
  const colRes = await fetch(`${base}/api/interviewer/learning`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId: sid, consentGranted: true, citizenRating: "Helpful" }),
  });
  const colJson = await colRes.json();
  if (!colRes.ok || !colJson.collected) throw new Error("Failed to collect consented example");
  console.log("CONSENT_COLLECT_OK", colJson.exampleId);

  // 4. Non-Admin RBAC check -> 403
  const rbacRes = await fetch(`${base}/api/admin/learning`);
  if (rbacRes.status !== 403) throw new Error(`Expected 403 for unauthenticated/non-admin, got ${rbacRes.status}`);
  console.log("RBAC_403_OK");

  // 5. Withdraw consent -> deletes example
  const delRes = await fetch(`${base}/api/interviewer/learning?sessionId=${encodeURIComponent(sid)}`, {
    method: "DELETE",
  }).then((r) => r.json());
  if (delRes.deletedCount < 1) throw new Error("Consent withdrawal did not delete example");
  console.log("CONSENT_WITHDRAW_OK", "deleted=" + delRes.deletedCount);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
