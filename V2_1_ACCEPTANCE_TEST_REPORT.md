# Samadhan Setu V2.1 — Real-World Acceptance & Verification Report

**Branch:** `feature/virtual-interviewer-v2` (no code changes introduced during this acceptance pass)  
**Production Branch (`origin/main`):** `951f86a` (V1 active; `INTERVIEWER_VERSION` unset)  
**Recommendation:** **NO-GO** for V2 deployment; **CONDITIONAL GO** for controlled local/staging demo once the 2 discovered gaps (`drainage` vs `water_supply` precedence and isolated staging `DATABASE_URL`) are addressed.

---

## 1. Verification of the 5 Specific Questions

### 1. Actual Nanded Geographic Coverage
- **Talukas:** `SAMPLE_TALUKAS` (`src/lib/triage.ts`) covers all **16** talukas of Nanded district (`Ardhapur` through `Umri`), matching `data/seed/grievances.csv` (`16` distinct talukas). The live `grievances` table has `20` distinct `broad_location_taluka` values.
- **Wards & Localities Gap:** `NANDED_WARDS_GEOJSON` covers **5** NWMC city wards, and `VERIFIED_NANDED_GEO_DICTIONARY` (`src/lib/interviewer/v2/nanded-geo-resolver.ts`) currently has **28** static entries (1 district, 15 talukas, 12 city localities/villages). However, the live `grievances` table has **69** distinct `broad_location_locality` values (e.g., `Barad`, `Mughat`, `Kuntur`, `Hanegaon`, `Islapur`, `Anjankhed`). Those unmapped DB villages safely return `UNRESOLVED` rather than false positives, but full village/town coverage requires loading verified DB records into the dictionary.

### 2. Real Marathi Voice Recognition (5 Spoken Sentences)
- **Limitation:** Headless CLI cannot capture live microphone audio or Browser Web Speech API `mr-IN` transcripts; only V2.1 text NLU & location extraction were executed on the 5 sentences (`4/5` passed, `27.94 ms` total across 18 checks):
  - `"आमच्या एरियात पाणी नाही येत."` → **PASS** (`water_supply`, `location: null`, `clarify_location`)
  - `"भाई, रोड एकदम खराब झालाय."` → **PASS** (`road_damage`, `location: null`, `clarify_location`)
  - `"कालपासून लाईट बंद आहे."` → **PASS** (`streetlight`, `location: null`, `clarify_location`)
  - `"नालीचं पाणी रोडवर येतंय."` → **FAIL (Category Mismatch):** Identified `grievance_identified: true`, `location: null`, `clarify_location`, **but classified as `water_supply` instead of `drainage`** because `inferCategoryFromText()` checks `पाणी` before `नाली`.
  - `"आमच्या भागात garbage collection होत नाही."` → **PASS** (`garbage`, `location: null`, `clarify_location`)
- **Live Mic ASR Transcription Accuracy:** **Not measured** (requires manual browser/device microphone test).

### 3. Location Accuracy & False-Positive Rate
- **13/13** controlled location cases passed (**0% false-positive rate** — `0` unverified/ordinary Marathi tokens saved as `CONFIRMED`):
  - Exact verified matches (`वजीराबादमध्ये`, `सिडकोमध्ये`, `तरोडा नाका`, `नांदगाव`, `नांदेडमध्ये`): `5/5` `CONFIRMED`
  - Phonetic typo (`वजीराबाथमध्ये`): `1/1` `NEEDS_CONFIRMATION` (never auto-saved)
  - Landmarks (`त्या हॉस्पिटलच्या बाजूला`, `त्या शाळेजवळ`): `2/2` `LANDMARK_REFERENCE`
  - Non-locations / unknown (`ही समस्या...`, `अहो, इथे...`, `रस्ता साफ नाही...`, `XyzUnknownVillage99`, unmapped DB village `बारड`): `5/5` `UNRESOLVED`

### 4. Dataset Separation & Exact Record Counts (`datasets/interviewer-v2/`)
- **SHCVB V2 Suite (`scripts/validate-shcvb-v2.mjs` — 1,532 records across 7 files):**
  - `llm_conversation_train.jsonl`: `1,028`
  - `llm_evaluation.jsonl`: `144`
  - `asr_speech_manifest.jsonl`: `60` (`audio_consented: false`, manifest-only)
  - `accessibility_speech_variations.jsonl`: `120`
  - `vad_turn_taking_eval.jsonl`: `60`
  - `mobile_device_eval.jsonl`: `60`
  - `adversarial_eval.jsonl`: `60`
- **Nanded Marathi V2.1 Suite (`scripts/generate-nanded-marathi-v21.mjs` — 15,600 records across 2 files):**
  - `nanded_marathi_train.jsonl`: `12,000`
  - `nanded_marathi_eval.jsonl`: `3,600`
- **Leakage Check:** Verified **0** overlapping citizen utterances between `nanded_marathi_eval.jsonl` (`3,600`) and both `nanded_marathi_train.jsonl` and `llm_conversation_train.jsonl`.

### 5. Production Isolation
- `origin/main` is unchanged at `951f86a` (V1). `.env.local` has no `INTERVIEWER_VERSION=v2` or `NEXT_PUBLIC_INTERVIEWER_V2=true`.
- **Critical Staging Gap:** `.env.local`'s `DATABASE_URL` points to `postgres.yaijwluggbkqibromvew` (the same Supabase PostgreSQL instance used by Railway production). An isolated staging `DATABASE_URL` must be configured before running writable E2E/submission tests.
- **Rollback:** Verified via `getInterviewerVersion()` (`"v1"` when env vars are unset); live Railway rollback is not needed because V2 is not deployed.

---

## 2. Acceptance Test Summary (Tests 1–6)

| Category | Executed | Passed | Failed | Not Executed / Blocker |
|---|---:|---:|---:|---|
| 5 Marathi Spoken Sentences (NLU) | 5 | 4 | 1 | `"नालीचं पाणी रोडवर येतंय."` classified as `water_supply`; live mic ASR not run |
| Location Accuracy & False Positives | 13 | 13 | 0 | `0%` false positives; DB village `बारड` unmapped (`UNRESOLVED`) |
| Dynamic V2 + V2.1 Regression Suites | 20+ | 20+ | 0 | Passed in Node (`test-nanded-v21.mjs`, `test-interviewer-v2-dynamic.mjs`) |
| Mobile Android & iOS Live Voice (Test 4) | 0 | 0 | 0 | **Not executed** (requires physical Android/iOS devices + live mic) |
| Live E2E DB Submission (Test 5) | 0 | 0 | 0 | **Skipped** to avoid writing test complaints to shared `postgres.yaijwluggbkqibromvew` |

**Remaining Blockers Before Controlled V2 Staging Demo:**
1. Fix `inferCategoryFromText()` precedence so `नाली` (`drainage`) takes priority over `पाणी` (`water_supply`) for `"नालीचं पाणी..."`.
2. Point staging to an isolated test `DATABASE_URL` (separate from `postgres.yaijwluggbkqibromvew`).
3. Expand `VERIFIED_NANDED_GEO_DICTIONARY` to load all 69 distinct `broad_location_locality` values from the database.
4. Run live microphone tests in Chrome Desktop + Android/iOS browsers to measure real `mr-IN` ASR transcription accuracy.
