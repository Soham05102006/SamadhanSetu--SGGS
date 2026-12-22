/**
 * SamadhanSetu Interviewer Dataset Validator.
 * Validates train.jsonl, val.jsonl, and test.jsonl for:
 *  - Consistent language codes (en, hi, mr, hi-Latn, mr-Latn)
 *  - Valid expected_next_key progression (never points backwards to already-filled slots)
 *  - Explicit category_code and issue_type labels
 *  - Unambiguous domain_allowed (public-grievance eligibility) & message_understood
 *  - Multi-turn conversation coverage
 *  - Zero split leakage across train / val / test
 */
import fs from "node:fs";
import path from "node:path";

const ALLOWED_LANGUAGES = new Set(["en", "hi", "mr", "hi-Latn", "mr-Latn"]);
const ALLOWED_INTENTS = new Set([
  "provide_grievance_information",
  "provide_location_only",
  "answer_follow_up",
  "correct_previous_answer",
  "report_multiple_grievances",
  "language_change",
  "off_topic",
  "unclear",
]);
const ALLOWED_NEXT_KEYS = new Set([
  "farm_problem_probe",
  "farm_water_source",
  "water_nature",
  "water_source_scope",
  "streetlight_scope",
  "drainage_nature",
  "location",
  "duration",
  "affectedPeople",
  "ask_evidence",
  "clarify_problem",
  "out_of_scope_redirect",
  "out_of_scope_reject",
]);

const ROMANIZED_HI_HINT = /\b(mere|ghar|paas|kaam|nahi|kar|rahi|hai|hamare|mein|pichle|hafta|hafte|kachra|uthaya|gaya|paani|pani)\b/i;
const ROMANIZED_MR_HINT = /\b(majhya|gharajawal|gharache|gharajavalchya|amchya|aahe|aahet|zala|khadde|padle|rasta|rastyavar|divasapasun|gallit|yet|nahi|madhe)\b/i;

function readJsonl(filePath) {
  const raw = fs.readFileSync(filePath, "utf8").trim();
  if (!raw) return [];
  return raw.split(/\r?\n/).map((line, idx) => {
    try {
      return JSON.parse(line);
    } catch (err) {
      throw new Error(`${filePath}:${idx + 1} invalid JSON: ${err.message}`);
    }
  });
}

function validateFile(name, records) {
  const errors = [];
  let multiTurnCount = 0;

  for (const r of records) {
    const prefix = `[${name}:${r.id || "UNKNOWN"}]`;

    if (!ALLOWED_LANGUAGES.has(r.language)) {
      errors.push(`${prefix} invalid language "${r.language}"`);
    }

    const isAsciiText = /^[\x00-\x7F]+$/.test(String(r.citizen_text || ""));
    if (isAsciiText && r.language === "en" && ROMANIZED_HI_HINT.test(r.citizen_text)) {
      errors.push(`${prefix} Romanized Hindi must use language "hi-Latn", not "en"`);
    }
    if (isAsciiText && (r.language === "mr" || r.language === "en") && ROMANIZED_MR_HINT.test(r.citizen_text)) {
      errors.push(`${prefix} Romanized Marathi must use language "mr-Latn", not "${r.language}"`);
    }

    if (!ALLOWED_INTENTS.has(r.expected_intent)) {
      errors.push(`${prefix} invalid expected_intent "${r.expected_intent}"`);
    }

    if (!ALLOWED_NEXT_KEYS.has(r.expected_next_key)) {
      errors.push(`${prefix} invalid expected_next_key "${r.expected_next_key}"`);
    }

    if (!Array.isArray(r.history)) {
      errors.push(`${prefix} history must be an array`);
    } else if (r.history.length >= 2) {
      multiTurnCount += 1;
    }

    const fields = r.expected_fields || {};
    if (!fields.category_code || !fields.issue_type) {
      errors.push(`${prefix} expected_fields must include explicit category_code and issue_type`);
    }

    const mergedState = { ...(r.state_before || {}), ...fields };
    if (r.expected_next_key === "duration" && mergedState.duration) {
      errors.push(`${prefix} expected_next_key points backwards to "duration" which is already filled`);
    }
    if (r.expected_next_key === "location" && (mergedState.locality || mergedState.taluka)) {
      if (mergedState.locality !== "माझ्या शेतामध्ये") {
        errors.push(`${prefix} expected_next_key points backwards to "location" which is already filled`);
      }
    }
    if (r.expected_next_key === "affectedPeople" && (mergedState.affectedPeople || mergedState.affected_scope)) {
      errors.push(`${prefix} expected_next_key points backwards to "affectedPeople" which is already filled`);
    }

    if (mergedState.publicOrPrivate === "private" && r.domain_allowed !== false) {
      errors.push(`${prefix} private issue must have domain_allowed: false`);
    }
    if (r.expected_intent === "off_topic" && r.domain_allowed !== false) {
      errors.push(`${prefix} off_topic must have domain_allowed: false`);
    }
    if (typeof r.message_understood !== "boolean") {
      errors.push(`${prefix} missing boolean message_understood`);
    }
  }

  return { errors, multiTurnCount };
}

const baseDir = path.join(process.cwd(), "datasets", "interviewer");
const train = readJsonl(path.join(baseDir, "train.jsonl"));
const val = readJsonl(path.join(baseDir, "val.jsonl"));
const test = readJsonl(path.join(baseDir, "test.jsonl"));

const trainRes = validateFile("train.jsonl", train);
const valRes = validateFile("val.jsonl", val);
const testRes = validateFile("test.jsonl", test);

const seenTexts = new Map();
const leakageErrors = [];
for (const [split, rows] of [
  ["train", train],
  ["val", val],
  ["test", test],
]) {
  for (const r of rows) {
    const key = String(r.citizen_text || "").trim().toLowerCase();
    if (seenTexts.has(key) && seenTexts.get(key) !== split) {
      leakageErrors.push(`Leakage between ${seenTexts.get(key)} and ${split}: "${r.citizen_text}"`);
    }
    seenTexts.set(key, split);
  }
}

const allErrors = [...trainRes.errors, ...valRes.errors, ...testRes.errors, ...leakageErrors];

console.log(
  JSON.stringify(
    {
      counts: { train: train.length, val: val.length, test: test.length },
      multiTurnCounts: {
        train: trainRes.multiTurnCount,
        val: valRes.multiTurnCount,
        test: testRes.multiTurnCount,
      },
      errorCount: allErrors.length,
      errors: allErrors,
    },
    null,
    2
  )
);

if (allErrors.length > 0) {
  process.exit(1);
}
