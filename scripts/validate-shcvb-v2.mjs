import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const DIR = path.join(process.cwd(), "datasets", "interviewer-v2");
const FILES = [
  "llm_conversation_train.jsonl",
  "llm_evaluation.jsonl",
  "asr_speech_manifest.jsonl",
  "accessibility_speech_variations.jsonl",
  "vad_turn_taking_eval.jsonl",
  "mobile_device_eval.jsonl",
  "adversarial_eval.jsonl",
];

function readJsonl(file) {
  const raw = fs.readFileSync(path.join(DIR, file), "utf8").trim();
  assert.ok(raw.length > 0, `${file} is empty`);
  return raw.split(/\r?\n/).map((line, idx) => {
    try {
      return JSON.parse(line);
    } catch (e) {
      throw new Error(`${file}:${idx + 1} invalid JSON: ${e.message}`);
    }
  });
}

const allIds = new Set();
const trainTexts = new Set();
const summary = {};

for (const file of FILES) {
  const rows = readJsonl(file);
  summary[file] = rows.length;
  for (const r of rows) {
    assert.ok(r.id, `${file}: missing id`);
    assert.equal(allIds.has(r.id), false, `Duplicate ID across V2 datasets: ${r.id}`);
    allIds.add(r.id);

    if (file === "llm_conversation_train.jsonl") {
      assert.ok(r.citizen && r.expected_response && r.intent && r.expected_action, `${r.id}: missing fields`);
      trainTexts.add(String(r.citizen).trim().toLowerCase());
    }
    if (file === "llm_evaluation.jsonl") {
      const norm = String(r.citizen || "").trim().toLowerCase();
      assert.equal(trainTexts.has(norm), false, `Train/eval leakage detected for ${r.id}`);
    }
    if (file === "asr_speech_manifest.jsonl") {
      assert.equal(r.data_type, "asr_eval_manifest_only", `${r.id}: must not masquerade as raw audio`);
      assert.equal(r.audio_consented, false, `${r.id}: unconsented audio must remain flagged false`);
    }
  }
}

console.log("[PASS] SHCVB V2 dataset validation:", JSON.stringify(summary));
