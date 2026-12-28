import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const SRC_DIR =
  "C:\\Users\\sneha\\.gemini\\antigravity\\brain\\c54fcfaa-772f-4672-952a-252fab7795fc\\scratch\\samadhansetu_dataset_v3_audit";
const OUT_DIR = path.join(process.cwd(), "datasets", "interviewer-v3");
fs.mkdirSync(OUT_DIR, { recursive: true });

const SYSTEM_PROMPT =
  "तू SamadhanSetu चा नागरी तक्रार मुलाखतकार आहेस. बोलीभाषेतील मराठी, हिंदी, इंग्रजी मिश्रण समजून घे. आधी समजलेली माहिती विसरू नको आणि ती पुन्हा विचारू नको. फक्त JSON दे: intent, subtype, location, location_status, duration, next_action, reply.";

function readJsonl(filePath) {
  return fs
    .readFileSync(filePath, "utf8")
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}

function isUnnaturalArtifact(text) {
  // Reject mechanical Devanagari+Roman+Marathi particle artifacts like "ऐका ना, hamare area mein ... हो"
  const hasLatin = /[a-zA-Z]{3,}/.test(text);
  const hasHindiRoman = /\b(hamare|mein|nahi|jal rahi|gatar tumbla)\b/i.test(text);
  const endsWithMarathiParticle = /\s+(?:हो|जी)\s*$/.test(text);
  return (hasLatin && hasHindiRoman && endsWithMarathiParticle) || /^ऐका ना,\s*hamare\b/i.test(text);
}

function makeConv(id, scenario, userTurns, finalState) {
  const messages = [{ role: "system", content: SYSTEM_PROMPT }];
  for (let i = 0; i < userTurns.length; i++) {
    messages.push({ role: "user", content: userTurns[i].user });
    messages.push({ role: "assistant", content: JSON.stringify(userTurns[i].assistant) });
  }
  return { id, scenario, source: "v3_curated_natural", messages, expected_final: finalState };
}

// Curated, genuinely distinct missing-scenario conversations for train / val / test
const CURATED_TRAIN = [
  makeConv("v3-trn-001", "multiple_grievances", [
    { user: "आमच्या सिडको भागात दोन दिवसांपासून पाणी येत नाहीये आणि कचरा गाडी पण आली नाही.", assistant: { intent: "multiple_grievances", subtype: "water_and_garbage", location: "CIDCO", location_status: "confirmed", duration: "दोन दिवसांपासून", next_action: "separate_grievances", reply: "समजलं, सिडको भागात पाण्याची आणि कचरा गाडीची अशा दोन समस्या आहेत. आपण दोन्ही तक्रारी स्वतंत्रपणे नोंदवूया का?" } },
  ]),
  makeConv("v3-trn-002", "emergency_hazard", [
    { user: "वजीराबाद मध्ये विजेचा उघडा तार तुटून पडला आहे, स्पार्किंग होतेय!", assistant: { intent: "emergency", subtype: "live_wire", location: "Vazirabad", location_status: "confirmed", duration: null, next_action: "emergency_redirect", reply: "हा तात्काळ जीवित धोका आहे. कृपया लगेच 112 किंवा महावितरण आपत्कालीन क्रमांकावर संपर्क साधा. मी ही तक्रार वजीराबादसाठी तातडीची म्हणून नोंदवत आहे." } },
  ]),
  makeConv("v3-trn-003", "humor_road", [
    { user: "तरोडा नाका रोडवर इतके खड्डे आहेत की आमची बाईक रोज डान्स करते.", assistant: { intent: "road_damage", subtype: "pothole", location: "Taroda Naka", location_status: "confirmed", duration: null, next_action: "ask_duration", reply: "तुम्ही खूप छान शब्दांत सांगितलं, पण ही खरंच गंभीर अडचण आहे. तरोडा नाका भागात हे खड्डे किती दिवसांपासून आहेत?" } },
  ]),
  makeConv("v3-trn-004", "sarcasm_water", [
    { user: "वाह, काय भारी सर्व्हिस आहे! आठवडा झाला नळाला थेंबभर पाणी नाही.", assistant: { intent: "water_supply", subtype: "no_water", location: null, location_status: "missing", duration: "आठवडा झाला", next_action: "ask_location", reply: "तुमची नाराजी समजू शकते. आठवड्यापासून पाणी येत नाहीये. कृपया तुमचा परिसर किंवा वॉर्ड सांगा." } },
  ]),
  makeConv("v3-trn-005", "stuttering_marathi", [
    { user: "पा... पा... पाणीच येत नाहीये आमच्या गल्लीत कालपासून.", assistant: { intent: "water_supply", subtype: "no_water", location: null, location_status: "missing", duration: "कालपासून", next_action: "ask_location", reply: "काही हरकत नाही, सावकाश बोला. कालपासून पाणी येत नाहीये हे समजलं. कोणत्या गल्लीत किंवा भागात ही समस्या आहे?" } },
  ]),
  makeConv("v3-trn-006", "non_location_demonstrative", [
    { user: "ही समस्या खूप दिवसांपासून आहे.", assistant: { intent: "unknown", subtype: null, location: null, location_status: "missing", duration: null, next_action: "clarify_problem", reply: "काळजी करू नका. ही समस्या नेमकी कशाबद्दल आहे — पाणी, रस्ता, गटार, कचरा की पथदिवा?" } },
  ]),
  makeConv("v3-trn-007", "landmark_reference", [
    { user: "त्या सरकारी हॉस्पिटलच्या बाजूला नाली तुंबली आहे.", assistant: { intent: "drainage", subtype: "drain_blocked", location: null, location_status: "landmark_only", duration: null, next_action: "clarify_location", reply: "समजलं, हॉस्पिटलजवळ नाली तुंबली आहे. कृपया त्या हॉस्पिटलचं नाव किंवा परिसर सांगाल का?" } },
  ]),
  makeConv("v3-trn-008", "already_told_you", [
    { user: "शिवाजी नगर मध्ये रस्ता खूप खराब झालाय.", assistant: { intent: "road_damage", subtype: "road_general", location: "Shivaji Nagar", location_status: "confirmed", duration: null, next_action: "ask_duration", reply: "समजलं, शिवाजी नगरमध्ये रस्ता खराब आहे. ही समस्या किती दिवसांपासून आहे?" } },
    { user: "मी आधीच सांगितलं ना रस्ता खराब आहे म्हणून!", assistant: { intent: "road_damage", subtype: "road_general", location: "Shivaji Nagar", location_status: "confirmed", duration: null, next_action: "ask_duration", reply: "तुमचं बरोबर आहे, शिवाजी नगरमधील रस्त्याची नोंद माझ्याकडे आहे. फक्त ही समस्या कधीपासून आहे तेवढं सांगाल का?" } },
  ]),
  makeConv("v3-trn-009", "roman_marathi_mixed", [
    { user: "Bhau, Itwara madhe road var khup khadde padle aahet, gadi chalavta yet nahi.", assistant: { intent: "road_damage", subtype: "pothole", location: "Itwara", location_status: "confirmed", duration: null, next_action: "ask_duration", reply: "Samajla, Itwara madhe rastyavar khadde aahet ani gadi chalavtana tras hotoy. Hi samasya kiti divsanpasun aahe?" } },
  ]),
  makeConv("v3-trn-010", "asr_error_and_correction", [
    { user: "माफ करा, वजीराबाद नाही, भाग्यनगरमध्ये स्ट्रीट लाईट बंद आहे तीन दिवसांपासून.", assistant: { intent: "streetlight", subtype: "streetlight_off", location: "Bhagya Nagar", location_status: "confirmed", duration: "तीन दिवसांपासून", next_action: "confirm_summary", reply: "ठीक आहे, मी ठिकाण बदलून भाग्यनगर नोंदवलं आहे. तीन दिवसांपासून स्ट्रीट लाईट बंद आहे, ही तक्रार नोंदवू का?" } },
  ]),
];

const CURATED_VAL = [
  makeConv("v3-val-001", "multiple_grievances", [
    { user: "मोंढा भागात रस्त्यावर खड्डे आहेत आणि स्ट्रीट लाईट पण बंद आहे.", assistant: { intent: "multiple_grievances", subtype: "road_and_streetlight", location: "Mondha", location_status: "confirmed", duration: null, next_action: "separate_grievances", reply: "समजलं, मोंढा भागात रस्ता आणि पथदिवा अशा दोन समस्या आहेत. आपण दोन्ही स्वतंत्र तक्रारी म्हणून नोंदवूया का?" } },
  ]),
  makeConv("v3-val-002", "non_location_demonstrative", [
    { user: "अहो इथे रस्त्यावर खूप कचरा साचला आहे.", assistant: { intent: "garbage", subtype: "garbage_pile", location: null, location_status: "missing", duration: null, next_action: "ask_location", reply: "समजलं, रस्त्यावर कचरा साचला आहे. हा रस्ता कोणत्या परिसरात किंवा वॉर्डमध्ये आहे?" } },
  ]),
  makeConv("v3-val-003", "roman_marathi_incomplete", [
    { user: "Amchya gallit... te pani...", assistant: { intent: "water_supply", subtype: null, location: null, location_status: "missing", duration: null, next_action: "clarify_problem", reply: "Savkash sanga. Panyachi samasya kay aahe — pani yet nahi, gadhul yetay ki leakage aahe?" } },
  ]),
];

const CURATED_TEST = [
  makeConv("v3-tst-001", "colloquial_trilingual_drainage", [
    { user: "Bhai, Hingoli Gate javal nali cha pani road var yetay, full smell yeto.", assistant: { intent: "drainage", subtype: "drain_overflow", location: "Hingoli Gate", location_status: "confirmed", duration: null, next_action: "ask_duration", reply: "समजलं, हिंगोली गेटजवळ नालीचं पाणी रस्त्यावर येत आहे. ही समस्या किती दिवसांपासून सुरू आहे?" } },
  ]),
  makeConv("v3-tst-002", "sarcasm_and_self_correction", [
    { user: "कमाल आहे! वाघाळा भागात तीन दिवसांपासून... नाही चार दिवसांपासून कचरा उचललाच नाही.", assistant: { intent: "garbage", subtype: "garbage_not_collected", location: "Waghala", location_status: "confirmed", duration: "चार दिवसांपासून", next_action: "confirm_summary", reply: "तुमची नाराजी समजू शकते. वाघाळा भागात चार दिवसांपासून कचरा उचलला गेला नाही, ही तक्रार नोंदवू का?" } },
  ]),
  makeConv("v3-tst-003", "landmark_school", [
    { user: "त्या शाळेजवळ मोठा खड्डा पडला आहे.", assistant: { intent: "road_damage", subtype: "pothole", location: null, location_status: "landmark_only", duration: null, next_action: "clarify_location", reply: "समजलं, शाळेजवळ खड्डा पडला आहे. कृपया त्या शाळेचं नाव किंवा परिसर सांगाल का?" } },
  ]),
];

function dedupAndClean(rows, forbiddenTexts) {
  const seen = new Set();
  const out = [];
  for (const r of rows) {
    const firstUser = String(r.messages?.find((m) => m.role === "user")?.content || "").trim();
    const key = firstUser.toLowerCase();
    if (!firstUser || seen.has(key) || forbiddenTexts.has(key) || isUnnaturalArtifact(firstUser)) {
      continue;
    }
    seen.add(key);
    out.push({ ...r, source: "v2_deduped_cleaned" });
  }
  return { out, seen };
}

const rawTrain = readJsonl(path.join(SRC_DIR, "train.jsonl"));
const rawVal = readJsonl(path.join(SRC_DIR, "val.jsonl"));
const rawTest = readJsonl(path.join(SRC_DIR, "test.jsonl"));
const rawReg = readJsonl(path.join(SRC_DIR, "regression.jsonl"));

// Build regression_v3 first so its texts are excluded from train/val/test
const regSet = new Set(rawReg.flatMap((r) => r.user_turns.map((t) => t.trim().toLowerCase())));

const { out: cleanTrain, seen: trainSeen } = dedupAndClean(rawTrain, regSet);
for (const c of CURATED_TRAIN) {
  const k = c.messages.find((m) => m.role === "user").content.trim().toLowerCase();
  if (!trainSeen.has(k) && !regSet.has(k)) {
    cleanTrain.push(c);
    trainSeen.add(k);
  }
}

const forbiddenForVal = new Set([...trainSeen, ...regSet]);
const { out: cleanVal, seen: valSeen } = dedupAndClean(rawVal, forbiddenForVal);
for (const c of CURATED_VAL) {
  const k = c.messages.find((m) => m.role === "user").content.trim().toLowerCase();
  if (!forbiddenForVal.has(k) && !valSeen.has(k)) {
    cleanVal.push(c);
    valSeen.add(k);
  }
}

const forbiddenForTest = new Set([...trainSeen, ...valSeen, ...regSet]);
const { out: cleanTest, seen: testSeen } = dedupAndClean(rawTest, forbiddenForTest);
for (const c of CURATED_TEST) {
  const k = c.messages.find((m) => m.role === "user").content.trim().toLowerCase();
  if (!forbiddenForTest.has(k) && !testSeen.has(k)) {
    cleanTest.push(c);
    testSeen.add(k);
  }
}

const writeJsonl = (name, rows) => {
  fs.writeFileSync(path.join(OUT_DIR, name), rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
};

writeJsonl("train_v3.jsonl", cleanTrain);
writeJsonl("val_v3.jsonl", cleanVal);
writeJsonl("test_v3.jsonl", cleanTest);
writeJsonl("regression_v3.jsonl", rawReg);

// Assert zero leakage across all splits
for (const r of cleanVal) {
  const k = r.messages.find((m) => m.role === "user").content.trim().toLowerCase();
  assert.equal(trainSeen.has(k), false, `Leakage train->val: ${r.id}`);
}
for (const r of cleanTest) {
  const k = r.messages.find((m) => m.role === "user").content.trim().toLowerCase();
  assert.equal(trainSeen.has(k) || valSeen.has(k), false, `Leakage ->test: ${r.id}`);
}

const readme = `# SamadhanSetu Interviewer Dataset V3

**Provenance & Separation:**
- Derived from audited \`samadhansetu_dataset.zip\` (deduplicated + unnatural mixed-particle clones removed) plus curated natural Nanded Marathi, Roman Marathi, Hinglish, emergency, multi-grievance, stuttering, sarcasm, humor, landmark, and demonstrative-guard examples.
- Original V1 (\`datasets/interviewer/\`), V2 (\`datasets/interviewer-v2/\`), and uploaded archive files remain untouched.
- Zero overlap verified across \`train_v3.jsonl\`, \`val_v3.jsonl\`, \`test_v3.jsonl\`, and \`regression_v3.jsonl\`.

## Counts
- \`train_v3.jsonl\`: ${cleanTrain.length}
- \`val_v3.jsonl\`: ${cleanVal.length}
- \`test_v3.jsonl\`: ${cleanTest.length}
- \`regression_v3.jsonl\`: ${rawReg.length}
`;
fs.writeFileSync(path.join(OUT_DIR, "README.md"), readme, "utf8");

console.log(JSON.stringify({
  train_v3: cleanTrain.length,
  val_v3: cleanVal.length,
  test_v3: cleanTest.length,
  regression_v3: rawReg.length,
  leakageVerifiedZero: true,
}, null, 2));
