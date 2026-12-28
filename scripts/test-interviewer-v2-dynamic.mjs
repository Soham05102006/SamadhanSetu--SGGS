import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");

const outDir = path.join(os.tmpdir(), "samadhan-v2-test");
fs.mkdirSync(outDir, { recursive: true });
for (const file of [
  "config.ts",
  "disfluency-normalizer.ts",
  "turn-taking.ts",
  "v2-conversation.ts",
  "nanded-geo-resolver.ts",
  "marathi-nlu.ts",
  "dynamic-engine.ts",
]) {
  const src = fs.readFileSync(path.join(process.cwd(), "src/lib/interviewer/v2", file), "utf8");
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  fs.writeFileSync(path.join(outDir, file.replace(/\.ts$/, ".js")), outputText, "utf8");
}

const { getInterviewerVersion } = require(path.join(outDir, "config.js"));
const {
  evaluateDynamicTurnV2,
  validateDynamicDecisionOutput,
} = require(path.join(outDir, "dynamic-engine.js"));
const { normalizeDisfluentTranscript } = require(path.join(outDir, "disfluency-normalizer.js"));
const { AdaptiveTurnTakingController } = require(path.join(outDir, "turn-taking.js"));

function emptySlots() {
  return {
    description: "",
    issueType: "",
    categoryClues: "",
    waterSource: "",
    publicOrPrivate: "unknown",
    taluka: "",
    locality: "",
    duration: "",
    affectedPeople: "",
    impact: "",
    severity: "MEDIUM",
    previousComplaints: "",
    evidenceNote: "",
  };
}

// 1. V1 default isolation
delete process.env.INTERVIEWER_VERSION;
delete process.env.NEXT_PUBLIC_INTERVIEWER_V2;
assert.equal(getInterviewerVersion(), "v1");

// 2. Mandatory Screenshot Bug Regression: "My area has very problem in..."
{
  const res = evaluateDynamicTurnV2({
    rawCitizenText: "My area has very problem in...",
    language: "en",
    slots: emptySlots(),
    history: [],
  });
  assert.equal(res.grievance_identified, false);
  assert.equal(res.next_action, "clarify_problem");
  assert.equal(/how long/i.test(res.next_question), false, "Must NOT ask duration before grievance is identified");
  assert.ok(res.next_question.includes("What kind of problem"));
}

// 3. Cases 2–8 Incomplete / Ambiguous Statements
{
  const c2 = evaluateDynamicTurnV2({
    rawCitizenText: "There is something wrong with the water...",
    language: "en",
    slots: emptySlots(),
    history: [],
  });
  assert.equal(c2.grievance_identified, false);
  assert.ok(/not coming.*dirty.*leakage/i.test(c2.next_question));

  const c3 = evaluateDynamicTurnV2({
    rawCitizenText: "Road... near my house... very bad...",
    language: "en",
    slots: emptySlots(),
    history: [],
  });
  assert.equal(c3.grievance_identified, false);
  assert.ok(/potholes.*damaged/i.test(c3.next_question));

  const c4 = evaluateDynamicTurnV2({
    rawCitizenText: "The light... the pole... not working...",
    language: "en",
    slots: emptySlots(),
    history: [],
  });
  assert.equal(c4.grievance_identified, false);
  assert.ok(/streetlight/i.test(c4.next_question));

  const c6 = evaluateDynamicTurnV2({
    rawCitizenText: "I don't know how to explain it.",
    language: "en",
    slots: emptySlots(),
    history: [],
  });
  assert.equal(c6.grievance_identified, false);
  assert.ok(/water, roads, electricity/i.test(c6.next_question));

  const c7 = evaluateDynamicTurnV2({
    rawCitizenText: "My area is bad.",
    language: "en",
    slots: emptySlots(),
    history: [],
  });
  assert.equal(c7.grievance_identified, false);
  assert.ok(/causing the problem/i.test(c7.next_question));

  const c8 = evaluateDynamicTurnV2({
    rawCitizenText: "There is water.",
    language: "en",
    slots: emptySlots(),
    history: [],
  });
  assert.equal(c8.grievance_identified, false);
  assert.ok(/water supply issue, dirty water, leakage/i.test(c8.next_question));
}

// 4. Multi-turn context retention & "already told you" handling
{
  const slots = emptySlots();
  slots.description = "Water is not coming.";
  const t2 = evaluateDynamicTurnV2({
    rawCitizenText: "Water is not coming.",
    language: "en",
    slots,
    history: [],
  });
  assert.equal(t2.grievance_identified, true);
  assert.equal(t2.next_action, "clarify_location");

  slots.locality = "Wazirabad";
  const t3 = evaluateDynamicTurnV2({
    rawCitizenText: "Wazirabad",
    language: "en",
    slots,
    history: [],
    askedKeys: ["location", "landmark"],
  });
  assert.equal(t3.grievance_identified, true);
  assert.equal(t3.next_action, "ask_duration");
  assert.equal(t3.confirmed_information.location, "Vazirabad");

  const repeatFrustration = evaluateDynamicTurnV2({
    rawCitizenText: "Actually, I already told you, the water is not coming!",
    language: "en",
    slots,
    history: [],
  });
  assert.ok(/Sorry for repeating myself/i.test(repeatFrustration.next_question));
  assert.equal(repeatFrustration.next_action, "ask_duration");
}

// 5. Low transcription confidence & schema validation guard
{
  const lowConf = evaluateDynamicTurnV2({
    rawCitizenText: "muffled audio...",
    language: "en",
    slots: emptySlots(),
    history: [],
    transcriptionConfidence: 0.31,
  });
  assert.equal(lowConf.grievance_identified, false);
  assert.equal(lowConf.next_action, "recover_transcription");

  // Guard rejects invalid LLM output trying to ask duration when grievance_identified is false
  const rejected = validateDynamicDecisionOutput({
    grievance_identified: false,
    next_action: "ask_duration",
    next_question: "How long has this been happening?",
  });
  assert.equal(rejected, null);
}

// 6. Disfluency & adaptive turn-taking
{
  const norm = normalizeDisfluentTranscript("पा... पा... पानी नहीं आ रहा।");
  assert.equal(norm.signals.hasStutter, true);
  assert.ok(norm.normalizedText.includes("पानी नहीं आ रहा"));

  const tt = new AdaptiveTurnTakingController();
  assert.equal(tt.getAdaptiveSilenceMs("My area has very problem in..."), 3400);
  assert.equal(tt.recordAsrFailure().suggestTextFallback, false);
  assert.equal(tt.recordAsrFailure().suggestTextFallback, true);
}

console.log("[PASS] Dynamic V2 Engine: screenshot bug, Cases 1-8, context memory, low-conf ASR, and anti-repetition all passed");
