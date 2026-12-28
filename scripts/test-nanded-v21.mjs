import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");

const outDir = path.join(os.tmpdir(), "samadhan-v21-test");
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

const { resolveNandedLocation } = require(path.join(outDir, "nanded-geo-resolver.js"));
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

// TEST 1: "ही समस्या खूप दिवसांपासून आहे." -> must NOT extract "ही" as locality
{
  const geo = resolveNandedLocation("ही समस्या खूप दिवसांपासून आहे.");
  assert.equal(geo.confirmationStatus, "UNRESOLVED");
  assert.equal(geo.canonicalName, null);
  assert.notEqual(geo.extractedCandidate, "ही");
}

// TEST 2: "आमच्या एरियात पाणी नाही येत." -> water_supply, location unspecified
{
  const res = evaluateDynamicTurnV2({
    rawCitizenText: "आमच्या एरियात पाणी नाही येत.",
    language: "mr",
    slots: emptySlots(),
    history: [],
  });
  assert.equal(res.grievance_identified, true);
  assert.equal(res.grievance_category, "water_supply");
  assert.equal(res.confirmed_information.location, null);
  assert.equal(res.next_action, "clarify_location");
}

// TEST 3: "वजीराबादमध्ये पाणी नाही." -> matches Vazirabad against verified dictionary
{
  const geo = resolveNandedLocation("वजीराबादमध्ये पाणी नाही.");
  assert.equal(geo.confirmationStatus, "CONFIRMED");
  assert.equal(geo.canonicalName, "Vazirabad");
  assert.equal(geo.taluka, "Nanded");
  assert.equal(geo.wardCode, "NWMC-W02");
}

// TEST 4: "रस्ता साफ नाही. रस्त्यावर मोठे खड्डे आहेत." -> road_damage, NO location extracted
{
  const res = evaluateDynamicTurnV2({
    rawCitizenText: "रस्ता साफ नाही. रस्त्यावर मोठे खड्डे आहेत.",
    language: "mr",
    slots: emptySlots(),
    history: [],
  });
  assert.equal(res.grievance_identified, true);
  assert.equal(res.grievance_category, "road_damage");
  assert.equal(res.confirmed_information.location, null);
  assert.equal(res.next_action, "clarify_location");
}

// TEST 5: "भाई, आमच्या एरियात light बंद आहे." -> streetlight, asks for area
{
  const res = evaluateDynamicTurnV2({
    rawCitizenText: "भाई, आमच्या एरियात light बंद आहे.",
    language: "mr",
    slots: emptySlots(),
    history: [],
  });
  assert.equal(res.grievance_identified, true);
  assert.equal(res.grievance_category, "streetlight");
  assert.equal(res.next_action, "clarify_location");
}

// TEST 6: "त्या हॉस्पिटलच्या बाजूला रस्ता खराब आहे." -> landmark cue, asks hospital name
{
  const geo = resolveNandedLocation("त्या हॉस्पिटलच्या बाजूला रस्ता खराब आहे.");
  assert.equal(geo.confirmationStatus, "LANDMARK_REFERENCE");
  assert.ok(geo.clarificationPrompt?.includes("हॉस्पिटल"));
}

// TEST 7: Mispronounced place name -> phonetic fuzzy match asks confirmation, does not auto-confirm
{
  const geo = resolveNandedLocation("वजीराबाथमध्ये पाणी नाही");
  assert.equal(geo.confirmationStatus, "NEEDS_CONFIRMATION");
  assert.equal(geo.canonicalName, "Vazirabad");
  assert.ok(geo.clarificationPrompt?.includes("Vazirabad"));
}

// TEST 8: Invalid / unknown locality -> UNRESOLVED, never invents replacement
{
  const geo = resolveNandedLocation("XyzUnknownColony99 मध्ये रस्ता खराब आहे");
  assert.equal(geo.confirmationStatus, "UNRESOLVED");
  assert.equal(geo.canonicalName, null);
}

// TEST 9: Location correction updates to new verified location cleanly
{
  const slots = emptySlots();
  slots.description = "पाणी येत नाही";
  slots.locality = "Vazirabad";
  const corrected = resolveNandedLocation("माफ करा, सिडकोमध्ये पाणी येत नाही");
  assert.equal(corrected.confirmationStatus, "CONFIRMED");
  assert.equal(corrected.canonicalName, "CIDCO");
  assert.equal(corrected.wardCode, "NWMC-W05");
}

// TEST 10: Tri-lingual Marathi + Hindi + English mixing in one sentence
{
  const res = evaluateDynamicTurnV2({
    rawCitizenText: "भाई, आमच्या एरियामध्ये water supply चा खूप issue आहे.",
    language: "mr",
    slots: emptySlots(),
    history: [],
  });
  assert.equal(res.grievance_identified, true);
  assert.equal(res.grievance_category, "water_supply");
  assert.equal(res.confirmed_information.location, null);
  assert.equal(res.next_action, "clarify_location");
}

console.log("[PASS] All 10 Nanded Marathi & Verified Geographic Resolution regression tests passed");
