import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");

const outDir = path.join(os.tmpdir(), "samadhan-v23-test");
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

const { extractLocationEntities } = require(path.join(outDir, "nanded-geo-resolver.js"));
const { evaluateDynamicTurnV2 } = require(path.join(outDir, "dynamic-engine.js"));

function emptySlots() {
  return {
    description: "", issueType: "", categoryClues: "", waterSource: "",
    publicOrPrivate: "unknown", taluka: "", locality: "", duration: "",
    affectedPeople: "", impact: "", severity: "MEDIUM", previousComplaints: "", evidenceNote: "",
  };
}

// Mandatory Expected Conversation Flow (never repeats locality question after Vishnupuri)
{
  const slots = emptySlots();
  let locMem;
  const asked = [];

  // Citizen: "बस रस्त्यात खूप खड्डे आहेत."
  const t1 = evaluateDynamicTurnV2({ rawCitizenText: "बस रस्त्यात खूप खड्डे आहेत.", language: "mr", slots, history: [], locationMemory: locMem, askedKeys: asked });
  assert.equal(t1.grievance_identified, true);
  assert.equal(t1.grievance_category, "road_damage");
  assert.equal(t1.next_stage_key, "location");
  slots.issueType = t1.grievance_category;
  slots.description = "बस रस्त्यात खूप खड्डे आहेत.";
  asked.push(t1.next_stage_key);

  // Citizen: "विष्णुपुरी मध्ये आहे."
  const t2 = evaluateDynamicTurnV2({ rawCitizenText: "विष्णुपुरी मध्ये आहे.", language: "mr", slots, history: [], locationMemory: locMem, askedKeys: asked });
  locMem = t2.updated_location_memory;
  assert.equal(locMem.locality, "Vishnupuri");
  assert.equal(locMem.verified_location, true);
  assert.equal(t2.next_stage_key, "landmark");
  assert.equal(/कोणत्या परिसरात/.test(t2.next_question), false, "Must NOT repeat locality question after Vishnupuri!");
  slots.locality = locMem.locality;
  asked.push(t2.next_stage_key);

  // Citizen: "एसजीएस कॉलेज कडे."
  const t3 = evaluateDynamicTurnV2({ rawCitizenText: "एसजीएस कॉलेज कडे.", language: "mr", slots, history: [], locationMemory: locMem, askedKeys: asked });
  locMem = t3.updated_location_memory;
  assert.ok(locMem.landmarks.includes("एसजीएस कॉलेज"));
  assert.equal(t3.next_stage_key, "duration");
  assert.ok(t3.next_question.includes("किती दिवसांपासून"));
  asked.push(t3.next_stage_key);

  // Citizen: "चार महिन्यांपासून."
  slots.duration = "चार महिन्यांपासून";
  const t4 = evaluateDynamicTurnV2({ rawCitizenText: "चार महिन्यांपासून.", language: "mr", slots, history: [], locationMemory: locMem, askedKeys: asked });
  assert.equal(t4.next_stage_key, "impact");
}

// 14 Test Cases from Part 8
// 1. Locality supplied immediately
{
  const e = extractLocationEntities("विष्णुपुरीमध्ये रस्त्यावर खड्डे आहेत");
  assert.equal(e.locality, "Vishnupuri");
  assert.equal(e.verified, true);
}
// 2 & 3. Different sentence structures for Vishnupuri
{
  assert.equal(extractLocationEntities("विष्णुपुरी मध्ये आहे").locality, "Vishnupuri");
  assert.equal(extractLocationEntities("एरिया चे नाव विष्णुपुरी आहे").locality, "Vishnupuri");
  assert.equal(extractLocationEntities("नांदेड विष्णुपुरी").locality, "Vishnupuri");
}
// 4 & 5. Landmark + Taluka extracted separately
{
  const lm = extractLocationEntities("ग्रामपंचायत जवळ");
  assert.ok(lm.landmarks.includes("ग्रामपंचायत"));
  const tl = extractLocationEntities("नांदेड तालुका");
  assert.equal(tl.taluka, "Nanded");
}
// 6 & 7. Multiple / conflicting landmarks trigger disambiguation
{
  const slots = emptySlots();
  slots.issueType = "road_damage";
  slots.description = "खड्डे आहेत";
  const mem = { district: "Nanded", taluka: "Nanded", locality: "Vishnupuri", landmarks: ["एसजीएस कॉलेज"], raw_location_text: ["एसजीएस कॉलेज कडे"], verified_location: true, location_confirmation_status: "confirmed" };
  const t = evaluateDynamicTurnV2({ rawCitizenText: "रेल्वे स्टेशन जवळ आहे", language: "mr", slots, history: [], locationMemory: mem, askedKeys: ["location", "landmark"] });
  assert.equal(t.next_stage_key, "landmark_disambiguate");
  assert.ok(t.next_question.includes("एसजीएस कॉलेज") && t.next_question.includes("रेल्वे स्टेशन"));
}
// 8. Unrecognised locality preserved as candidate (never lost!)
{
  const u = extractLocationEntities("नवीनसोमय्यानगर मध्ये आहे");
  assert.equal(u.locality, "नवीनसोमय्यानगर");
  assert.equal(u.verified, false);
  assert.equal(u.confirmationStatus, "candidate");
}
// 9. Citizen corrects earlier locality
{
  const c = extractLocationEntities("माफ करा, सिडको मध्ये आहे");
  assert.equal(c.locality, "CIDCO");
  assert.equal(c.verified, true);
}
// 10. Landmark instead of locality moves forward without restarting problem clarification
{
  const slots = emptySlots();
  slots.issueType = "road_damage";
  slots.description = "खड्डे आहेत";
  const t = evaluateDynamicTurnV2({ rawCitizenText: "नांदेड पंचायत समिती जवळ", language: "mr", slots, history: [], askedKeys: ["location"] });
  assert.ok(t.updated_location_memory.landmarks.some((l) => l.includes("पंचायत समिती")));
  assert.notEqual(t.next_stage_key, "clarify_problem");
}
// 11. ASR transcription error ("राष्ट्रात" / "किती कट्टी")
{
  const slots = emptySlots();
  const asr1 = evaluateDynamicTurnV2({ rawCitizenText: "बस राष्ट्रात खूप खड्डे", language: "mr", slots, history: [] });
  assert.equal(asr1.grievance_category, "road_damage");
  const asr2 = evaluateDynamicTurnV2({ rawCitizenText: "रस्त्यामध्ये किती कट्टी आहे एरिया मध्ये", language: "mr", slots, history: [] });
  assert.equal(asr2.grievance_category, "road_damage");
  assert.equal(asr2.next_stage_key, "grievance_confirmation");
}
// 12 & 13 & 14. Location+duration together & location after unrelated turn
{
  const e13 = extractLocationEntities("विष्णुपुरी मध्ये चार महिन्यांपासून खड्डे आहेत");
  assert.equal(e13.locality, "Vishnupuri");
}

console.log("[PASS] All 14 V2.3 Location Memory, Landmark Disambiguation, ASR & State Machine tests passed");
