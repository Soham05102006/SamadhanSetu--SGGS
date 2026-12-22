const base = process.env.BENCHMARK_URL || "http://127.0.0.1:3011";

async function api(body) {
  const t0 = performance.now();
  const res = await fetch(`${base}/api/interviewer/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return { state: json.state, ms: Math.round(performance.now() - t0) };
}

async function runBenchmark() {
  const results = [];
  const latencies = [];

  async function check(name, fn) {
    try {
      const detail = await fn();
      results.push({ name, pass: true, detail });
    } catch (err) {
      results.push({ name, pass: false, detail: err.message });
    }
  }

  // 1. Part 13 Complete Marathi Farm Water Shortage Acceptance Test
  await check("01_Marathi_Farm_Water_Complete_Flow", async () => {
    const s0 = await api({ action: "START", language: "mr" });
    const sid = s0.state.sessionId;
    latencies.push(s0.ms);

    const t1 = await api({ action: "TURN", sessionId: sid, citizenText: "माझ्या शेतामध्ये." });
    latencies.push(t1.ms);
    if (t1.state.currentQuestionKey !== "farm_problem_probe") {
      throw new Error(`Expected farm_problem_probe, got ${t1.state.currentQuestionKey}`);
    }

    const t2 = await api({
      action: "TURN",
      sessionId: sid,
      citizenText: "माझ्या शेतामध्ये खूप पाण्याची कमतरता आहे.",
    });
    latencies.push(t2.ms);
    if (t2.state.currentQuestionKey !== "farm_water_source") {
      throw new Error(`Expected farm_water_source, got ${t2.state.currentQuestionKey}`);
    }

    const t3 = await api({
      action: "TURN",
      sessionId: sid,
      citizenText: "कालव्याला तीन दिवसांपासून पाणी आलेले नाही.",
    });
    latencies.push(t3.ms);
    if (t3.state.slots.publicOrPrivate !== "public") {
      throw new Error(`Expected public canal, got ${t3.state.slots.publicOrPrivate}`);
    }
    if (!t3.state.slots.duration) throw new Error("Duration not extracted");
    if (t3.state.currentQuestionKey !== "affectedPeople") {
      throw new Error(`Expected affectedPeople, got ${t3.state.currentQuestionKey}`);
    }

    const t4 = await api({ action: "TURN", sessionId: sid, citizenText: "हो, सगळ्यांनाच." });
    latencies.push(t4.ms);
    if (t4.state.currentQuestionKey !== "location") {
      throw new Error(`Expected location, got ${t4.state.currentQuestionKey}`);
    }

    const t5 = await api({ action: "TURN", sessionId: sid, citizenText: "मला एक विनोद सांगा." });
    latencies.push(t5.ms);
    if (t5.state.currentQuestionKey !== "location" || t5.state.language !== "mr") {
      throw new Error("Off-topic redirect failed to preserve location question & mr language");
    }

    const t6 = await api({ action: "TURN", sessionId: sid, citizenText: "माझं गाव नांदगाव आहे." });
    latencies.push(t6.ms);
    if (!t6.state.slots.locality.includes("नांदगाव")) {
      throw new Error(`Expected नांदगाव, got ${t6.state.slots.locality}`);
    }
    if (t6.state.currentQuestionKey !== "ask_evidence") {
      throw new Error(`Expected ask_evidence, got ${t6.state.currentQuestionKey}`);
    }
    return `cat=${t6.state.triage?.category?.category_id}, loc=${t6.state.slots.locality}, dur=${t6.state.slots.duration}`;
  });

  // 2. Private Irrigation Out-of-Scope Guard
  await check("02_Private_Irrigation_Out_Of_Scope", async () => {
    const s0 = await api({ action: "START", language: "mr" });
    await api({ action: "TURN", sessionId: s0.state.sessionId, citizenText: "माझ्या शेतामध्ये खूप पाण्याची कमतरता आहे." });
    const t2 = await api({ action: "TURN", sessionId: s0.state.sessionId, citizenText: "माझी वैयक्तिक विहीर आहे." });
    latencies.push(t2.ms);
    if (!t2.state.currentPrompt.includes("कार्यकक्षेबाहेर")) {
      throw new Error("Did not explain private irrigation out-of-scope limitation");
    }
    return "Politely rejected private irrigation";
  });

  // 3. Streetlight Sequential Context
  await check("03_Streetlight_No_Repeated_Questions", async () => {
    const s0 = await api({ action: "START", language: "en" });
    const t1 = await api({ action: "TURN", sessionId: s0.state.sessionId, citizenText: "The streetlight outside my house is not working." });
    if (t1.state.currentQuestionKey !== "streetlight_scope") throw new Error("Expected streetlight_scope");
    const t2 = await api({ action: "TURN", sessionId: s0.state.sessionId, citizenText: "The whole area is dark." });
    if (t2.state.currentQuestionKey !== "duration") throw new Error("Expected duration");
    const t3 = await api({ action: "TURN", sessionId: s0.state.sessionId, citizenText: "Since yesterday." });
    if (t3.state.currentQuestionKey !== "location") throw new Error("Expected location");
    return `cat=${t3.state.triage?.category?.category_id}`;
  });

  // 4. Multiple Grievances
  await check("04_Multiple_Grievances", async () => {
    const s0 = await api({ action: "START", language: "en" });
    const t1 = await api({ action: "TURN", sessionId: s0.state.sessionId, citizenText: "There is a drainage blockage and garbage has not been collected for a week." });
    if (t1.state.grievances.length < 2) throw new Error("Did not create 2 drafts");
    return `drafts=${t1.state.grievances.length}`;
  });

  // 5. Language Switch Preserving Context
  await check("05_Language_Switch_Preserves_State", async () => {
    const s0 = await api({ action: "START", language: "en" });
    await api({ action: "TURN", sessionId: s0.state.sessionId, citizenText: "There is no water supply in my area for 3 days." });
    const t2 = await api({ action: "TURN", sessionId: s0.state.sessionId, citizenText: "Can you speak in Hindi?" });
    if (t2.state.language !== "hi" || !t2.state.slots.duration) throw new Error("Lost context on Hindi switch");
    return "Switched to hi with duration intact";
  });

  // 6. Correction Handling
  await check("06_Correction_Updates_Slot", async () => {
    const s0 = await api({ action: "START", language: "en" });
    await api({ action: "TURN", sessionId: s0.state.sessionId, citizenText: "Water pipe leaking in Ward 12 since yesterday." });
    const t2 = await api({ action: "TURN", sessionId: s0.state.sessionId, citizenText: "Actually, it started three days ago." });
    if (!t2.state.slots.duration.toLowerCase().includes("three")) throw new Error("Did not update duration");
    return `dur=${t2.state.slots.duration}`;
  });

  // 7. Romanized Hindi & Romanized Marathi
  await check("07_Romanized_Hindi_And_Marathi", async () => {
    const h0 = await api({ action: "START", language: "en" });
    const h1 = await api({ action: "TURN", sessionId: h0.state.sessionId, citizenText: "Mere ghar ke paas street light kaam nahi kar rahi." });
    const m0 = await api({ action: "START", language: "mr" });
    const m1 = await api({ action: "TURN", sessionId: m0.state.sessionId, citizenText: "Majhya gharajawal rasta kharab zala aahe ani khadde padle aahet." });
    return `hi_cat=${h1.state.triage?.category?.category_id}, mr_cat=${m1.state.triage?.category?.category_id}`;
  });

  // 8. Ambiguous / Duplicate / Session Recovery
  await check("08_Ambiguous_Duplicate_And_Recovery", async () => {
    const s0 = await api({ action: "START", language: "en" });
    const u1 = await api({ action: "TURN", sessionId: s0.state.sessionId, messageId: "dup-1", citizenText: "That thing near the road is not working." });
    const u2 = await api({ action: "TURN", sessionId: s0.state.sessionId, messageId: "dup-1", citizenText: "That thing near the road is not working." });
    if (u1.state.messages.length !== u2.state.messages.length) throw new Error("Duplicate message processed");
    const rec = await fetch(`${base}/api/interviewer/session?sessionId=${encodeURIComponent(s0.state.sessionId)}`);
    if (!rec.ok) throw new Error("Session recovery GET failed");
    return "Idempotency & recovery verified";
  });

  const passed = results.filter((r) => r.pass).length;
  const avgMs = latencies.length > 0 ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0;
  console.log(JSON.stringify({ totalTests: results.length, passed, failed: results.length - passed, avgLatencyMs: avgMs, results }, null, 2));
  if (passed !== results.length) process.exit(1);
}

runBenchmark().catch((e) => {
  console.error(e);
  process.exit(1);
});
