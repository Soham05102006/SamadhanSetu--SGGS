import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");

const outDir = path.join(os.tmpdir(), "samadhan-v22-test");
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

const { evaluateDynamicTurnV2 } = require(path.join(outDir, "dynamic-engine.js"));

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

// Mandatory Part 1 Bug Conversation (Tests 1, 2, 3)
{
  const slots = emptySlots();
  const t1 = evaluateDynamicTurnV2({
    rawCitizenText: "हो आमचा एरिया मध्ये खड्डे खूप आहे रस्त्यात",
    language: "mr",
    slots,
    history: [],
  });
  assert.equal(t1.grievance_identified, true);
  assert.equal(t1.grievance_category, "road_damage");
  assert.equal(t1.grievance_subtype, "potholes");
  assert.equal(t1.next_action, "clarify_location");
  assert.equal(/कृपया स्पष्ट करा की तुम्हाला कोणती नागरी समस्या/.test(t1.next_question), false);
  assert.ok(t1.diagnostics?.activeNlu?.startsWith("marathi_colloquial_hybrid_v2_"));

  // Preserve context across Turns 2 & 3
  slots.issueType = t1.grievance_category;
  slots.categoryClues = t1.grievance_subtype;
  slots.description = "हो आमचा एरिया मध्ये खड्डे खूप आहे रस्त्यात";

  const t2 = evaluateDynamicTurnV2({
    rawCitizenText: "रस्त्या ची सुविधा बरोबर नाही",
    language: "mr",
    slots,
    history: [{ id: "1", role: "citizen", text: "हो आमचा एरिया मध्ये खड्डे खूप आहे रस्त्यात", language: "mr", timestamp: "" }],
  });
  assert.equal(t2.grievance_identified, true);
  assert.equal(t2.grievance_category, "road_damage");
  assert.equal(/कृपया स्पष्ट करा की तुम्हाला कोणती नागरी समस्या/.test(t2.next_question), false);

  const t3 = evaluateDynamicTurnV2({
    rawCitizenText: "रस्ते बरोबर नाही आमचे एरियामध्ये",
    language: "mr",
    slots,
    history: [
      { id: "1", role: "citizen", text: "हो आमचा एरिया मध्ये खड्डे खूप आहे रस्त्यात", language: "mr", timestamp: "" },
      { id: "2", role: "citizen", text: "रस्त्या ची सुविधा बरोबर नाही", language: "mr", timestamp: "" },
    ],
  });
  assert.equal(t3.grievance_identified, true);
  assert.equal(t3.grievance_category, "road_damage");
  assert.equal(/कृपया स्पष्ट करा की तुम्हाला कोणती नागरी समस्या/.test(t3.next_question), false);
}

// TEST 4: "आमच्या एरियात रोड खराब आहे पण खड्डे नाहीत." -> road_damage, NOT potholes
{
  const t4 = evaluateDynamicTurnV2({
    rawCitizenText: "आमच्या एरियात रोड खराब आहे पण खड्डे नाहीत.",
    language: "mr",
    slots: emptySlots(),
    history: [],
  });
  assert.equal(t4.grievance_identified, true);
  assert.equal(t4.grievance_category, "road_damage");
  assert.notEqual(t4.grievance_subtype, "potholes");
}

// TEST 5: "भाई, रोड एकदम खराब झालाय."
{
  const t5 = evaluateDynamicTurnV2({
    rawCitizenText: "भाई, रोड एकदम खराब झालाय.",
    language: "mr",
    slots: emptySlots(),
    history: [],
  });
  assert.equal(t5.grievance_identified, true);
  assert.equal(t5.grievance_category, "road_damage");
}

// TEST 6: "गाडी घेऊन जाताना खूप त्रास होतो." (with road_damage context) -> impact, preserves road_damage
{
  const slots = emptySlots();
  slots.issueType = "road_damage";
  slots.description = "आमच्या एरियात रोड खराब आहे";
  const t6 = evaluateDynamicTurnV2({
    rawCitizenText: "गाडी घेऊन जाताना खूप त्रास होतो.",
    language: "mr",
    slots,
    history: [],
  });
  assert.equal(t6.grievance_identified, true);
  assert.equal(t6.grievance_category, "road_damage");
  assert.ok(t6.impact_noted?.includes("त्रास होतो"));
}

// TEST 7: "नाही, खड्डे नाहीत. रस्त्यावर पाणी साचतं." -> corrects subtype to road_waterlogging
{
  const slots = emptySlots();
  slots.issueType = "road_damage";
  slots.categoryClues = "potholes";
  slots.description = "रस्त्यात खड्डे आहेत";
  const t7 = evaluateDynamicTurnV2({
    rawCitizenText: "नाही, खड्डे नाहीत. रस्त्यावर पाणी साचतं.",
    language: "mr",
    slots,
    history: [],
  });
  assert.equal(t7.grievance_identified, true);
  assert.equal(t7.grievance_category, "road_damage");
  assert.equal(t7.grievance_subtype, "road_waterlogging");
}

// TEST 8: "आमच्या एरियात पाणी येत नाही." -> water_supply
{
  const t8 = evaluateDynamicTurnV2({
    rawCitizenText: "आमच्या एरियात पाणी येत नाही.",
    language: "mr",
    slots: emptySlots(),
    history: [],
  });
  assert.equal(t8.grievance_identified, true);
  assert.equal(t8.grievance_category, "water_supply");
}

// TEST 9: "Road pe bahut khadde hain." -> road_damage
{
  const t9 = evaluateDynamicTurnV2({
    rawCitizenText: "Road pe bahut khadde hain.",
    language: "hi",
    slots: emptySlots(),
    history: [],
  });
  assert.equal(t9.grievance_identified, true);
  assert.equal(t9.grievance_category, "road_damage");
}

// TEST 10: "आमच्या area मध्ये road चा problem आहे." -> road_damage
{
  const t10 = evaluateDynamicTurnV2({
    rawCitizenText: "आमच्या area मध्ये road चा problem आहे.",
    language: "mr",
    slots: emptySlots(),
    history: [],
  });
  assert.equal(t10.grievance_identified, true);
  assert.equal(t10.grievance_category, "road_damage");
}

// Bonus: Drainage precedence fix from V2.1 ("नालीचं पाणी रोडवर येतंय." -> drainage, not water_supply)
{
  const td = evaluateDynamicTurnV2({
    rawCitizenText: "नालीचं पाणी रोडवर येतंय.",
    language: "mr",
    slots: emptySlots(),
    history: [],
  });
  assert.equal(td.grievance_identified, true);
  assert.equal(td.grievance_category, "drainage");
}

console.log("[PASS] All 10 Nanded Colloquial Marathi V2.2 tests + drainage precedence passed");
