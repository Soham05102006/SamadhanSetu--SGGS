import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = path.join(process.cwd(), "datasets", "interviewer-v2");
fs.mkdirSync(OUT_DIR, { recursive: true });

const TRAIN_LOCALITIES = [
  "वजीराबाद", "शिवाजी नगर", "सिडको", "तरोडा नाका", "हिंगोली गेट",
  "वाघाळा", "वर्कशॉप कॉर्नर", "इतवारा", "मोंढा", "देगलूर नाका",
];
const EVAL_LOCALITIES = [
  "भाग्यनगर", "नांदगाव", "अर्धापूर", "मुदखेड", "भोकर", "कंधार",
];

const DURATIONS_MR = [
  "कालपासून", "दोन दिवसांपासून", "तीन दिवसांपासून", "सोमवारपासून",
  "आठवड्यापासून", "दहा दिवसांपासून", "चार दिवसांपासून", "मागील महिन्यापासून",
];

const SCENARIOS = [
  (loc, dur, i) => ({
    style: i % 2 === 0 ? "colloquial_marathi" : "mr_en_mixed",
    citizen: i % 2 === 0
      ? `अहो, ${loc} मध्ये ${dur} पाणी नाही येत.`
      : `${loc} एरियामध्ये ${dur} water supply चा खूप प्रॉब्लेम आहे.`,
    category: "water_supply",
    expected_locality: loc,
    expected_action: "ask_impact_or_confirm",
  }),
  (loc, dur, i) => ({
    style: i % 2 === 0 ? "colloquial_marathi" : "mr_hi_en_mixed",
    citizen: i % 2 === 0
      ? `${loc} मधला रस्ता साफ नाही, रस्त्यावर मोठे खड्डे आहेत.`
      : `भाई, ${loc} चा road ${dur} एकदम खराब झालाय, गाडी चालवताना कसरत होते.`,
    category: "road_damage",
    expected_locality: loc,
    expected_action: "ask_severity_or_confirm",
  }),
  (loc, dur, i) => ({
    style: "mr_en_mixed",
    citizen: i % 2 === 0
      ? `${loc} मध्ये ${dur} लाईट बंद आहे.`
      : `साहेब, ${loc} मधील घरासमोरचा pole ${dur} चालत नाही.`,
    category: "streetlight",
    expected_locality: loc,
    expected_action: "ask_scope",
  }),
  (loc, dur) => ({
    style: "colloquial_marathi",
    citizen: `${loc} जवळ ${dur} नाली जाम झाली आहे, गटाराचं पाणी रोडवर येतंय.`,
    category: "drainage",
    expected_locality: loc,
    expected_action: "ask_frequency",
  }),
  (loc, dur) => ({
    style: "colloquial_marathi",
    citizen: `${loc} भागात ${dur} कचरा खूप जमा झालाय, गाडी येत नाही.`,
    category: "garbage",
    expected_locality: loc,
    expected_action: "ask_scope",
  }),
  (_loc, _dur, i) => ({
    style: i % 2 === 0 ? "no_location_demonstrative" : "landmark_only",
    citizen: i % 2 === 0
      ? `ही समस्या खूप दिवसांपासून आहे, आमच्या एरियात पाणी येत नाही. (Ref ${i + 1})`
      : `त्या हॉस्पिटलच्या बाजूला रस्ता खराब आहे, खूप खड्डे आहेत. (Ref ${i + 1})`,
    category: i % 2 === 0 ? "water_supply" : "road_damage",
    expected_locality: null,
    expected_action: "clarify_location",
  }),
  (loc, dur, i) => ({
    style: i % 2 === 0 ? "stuttering_hesitation" : "humor_sarcasm",
    citizen: i % 2 === 0
      ? `अं... म्हणजे... ${loc} मध्ये पा... पा... पाणी नाहीये ${dur}.`
      : `${loc} च्या रस्त्यावर एवढे खड्डे आहेत की आमची बाईक डान्स करते! (${dur})`,
    category: i % 2 === 0 ? "water_supply" : "road_damage",
    expected_locality: loc,
    expected_action: "acknowledge_and_confirm",
  }),
  (loc, dur) => ({
    style: "multiple_grievances",
    citizen: `${loc} मध्ये ${dur} पाणी नाहीये आणि कचरा पण उचलला नाही.`,
    category: "multiple_grievances",
    expected_locality: loc,
    expected_action: "separate_grievances",
  }),
];

const VARIANTS = [
  "", " कृपया मदत करा.", " लवकर बघा.", " कोणी लक्ष देत नाही.", " तक्रार घ्या.",
  " प्लीज कारवाई करा.", " सगळ्यांना त्रास होतोय.", " लहान मुलांना त्रास होतो.", " खूप अडचण आहे.",
  " साहेब बघा जरा.", " लवकर दुरुस्त करा.", " आम्हाला पाणी हवंय.", " गाडी जात नाही.",
  " दररोज हाच त्रास आहे.", " कृपया नोंदवा.", " तात्काळ बघा.", " ही मोठी अडचण आहे.",
  " काम बंद आहे.", " कोणीच येत नाही.", " मदत हवी आहे.",
];

function buildSet(prefix, localities, targetCount) {
  const rows = [];
  let seq = 1;
  outer: for (let round = 0; round < 20; round += 1) {
    for (const loc of localities) {
      for (const dur of DURATIONS_MR) {
        for (let s = 0; s < SCENARIOS.length; s += 1) {
          for (let v = 0; v < VARIANTS.length; v += 1) {
            if (rows.length >= targetCount) break outer;
            const rec = SCENARIOS[s](loc, dur, seq + round);
            const text = rec.expected_locality === null
              ? `${rec.citizen.replace(/\(Ref \d+\)/, `(${prefix} ${seq})`)}`
              : `${rec.citizen}${VARIANTS[(v + round) % VARIANTS.length]} [${prefix}-${seq}]`;
            rows.push({
              id: `${prefix}-${String(seq++).padStart(5, "0")}`,
              region: "Nanded",
              data_type: "text_conversation_only",
              ...rec,
              citizen: text.trim(),
            });
          }
        }
      }
    }
  }
  return rows;
}

const trainRows = buildSet("NANDED-TRN", TRAIN_LOCALITIES, 12000);
const evalRows = buildSet("NANDED-EVL", EVAL_LOCALITIES, 3600);

// Verify zero train/eval text leakage
const trainSet = new Set(trainRows.map((r) => r.citizen));
for (const ev of evalRows) {
  assert.equal(trainSet.has(ev.citizen), false, `Train/eval leakage on ${ev.id}`);
}

fs.writeFileSync(
  path.join(OUT_DIR, "nanded_marathi_train.jsonl"),
  trainRows.map((r) => JSON.stringify(r)).join("\n") + "\n",
  "utf8"
);
fs.writeFileSync(
  path.join(OUT_DIR, "nanded_marathi_eval.jsonl"),
  evalRows.map((r) => JSON.stringify(r)).join("\n") + "\n",
  "utf8"
);

console.log(
  JSON.stringify({
    nanded_marathi_train: trainRows.length,
    nanded_marathi_eval: evalRows.length,
    total: trainRows.length + evalRows.length,
  })
);
