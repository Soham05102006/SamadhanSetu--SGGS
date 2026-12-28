# Samadhan Setu — AI Interviewer Dataset V3 Audit & Performance Report

**Date:** 2026-12-28  
**Branch:** `feature/virtual-interviewer-v2` (V1 production on `main` @ `951f86a` untouched)

---

## 1. Dataset Quality & Duplicate Analysis (`samadhansetu_dataset.zip`)
- **Counts & JSON Validity:** `train.jsonl` (`12,000`), `val.jsonl` (`1,500`), `test.jsonl` (`1,500`), `regression.jsonl` (`10`) — all valid JSON.
- **Duplicates:** `3,417` exact first-turn duplicates in `train.jsonl` (`28.5%`), `320` in `val.jsonl` (`21.3%`), `303` in `test.jsonl` (`20.2%`).
- **Train/Eval Leakage:** `6` first-turn texts in `val.jsonl` and `6` in `test.jsonl` overlapped with `train.jsonl`.
- **Language & Missing Scenario Analysis:** Combinatorial template mixing produced unnatural artifacts (`"ऐका ना, hamare area mein ... हो"`), `road_damage` was `35.1%` vs `streetlight` `6.0%`, and `0` examples existed for multi-grievance, emergency (`112`), stuttering, humor/sarcasm, `"I already told you"`, landmark-only, or demonstrative non-location (`"ही"`) guards.

## 2. Runtime Root-Cause Report
- The generic clarification loop on `"हो आमचा एरिया मध्ये खड्डे खूप आहे रस्त्यात"` → `"रस्त्या ची सुविधा बरोबर नाही"` → `"रस्ते बरोबर नाही आमचे एरियामध्ये"` was caused by V1 `evaluateDomainGuard()` (`src/lib/interviewer/domain-guard.ts`) missing inflected/spaced Marathi road terms (`रस्त्यात`, `रस्त्या ची`, `रस्ते`) and overriding V2.1 turns, plus stale local server builds.
- V2.2 (`marathi-nlu.ts`, `dynamic-engine.ts`, `interview-engine.ts`) fixed spacing normalization, subtype retention, `drainage`-before-`water_supply` precedence, and V1 fallback bypass when `INTERVIEWER_VERSION=v2`.

## 3. V3 Dataset Created (`datasets/interviewer-v3/`)
Built via `scripts/build-dataset-v3.mjs` (original V1, V2, and uploaded archive files left untouched):
- `datasets/interviewer-v3/train_v3.jsonl`: **8,270** (deduplicated, cleaned of mechanical mixed-particle clones, + curated missing scenarios)
- `datasets/interviewer-v3/val_v3.jsonl`: **1,135** (strictly disjoint)
- `datasets/interviewer-v3/test_v3.jsonl`: **1,100** (strictly disjoint)
- `datasets/interviewer-v3/regression_v3.jsonl`: **10** (strictly excluded from train/val/test)
- `datasets/interviewer-v3/README.md`

## 4. Recommended Training Approach
- **No model training was executed in this step** (do not claim trained weights without logs/held-out eval).
- Recommended: LoRA/QLoRA fine-tuning of the target Ollama/Llama model on `train_v3.jsonl` with `val_v3.jsonl` early stopping, evaluated strictly against `test_v3.jsonl` and `regression_v3.jsonl`, keeping V2.2 deterministic guards as a safety validator (`validateDynamicDecisionOutput()`).

## 5. Live Staging API & Regression Results
- **Live HTTP `/api/interviewer/session` (`http://127.0.0.1:3000`, `INTERVIEWER_VERSION=v2`):** **10/10 PASS** across `reg-1`–`reg-10` (`588–699 ms` per turn; note `LLM_BASE_URL` is unset in `.env.local`, so live turns ran on V2.2 hybrid deterministic NLU rather than an active Ollama instance; temporary `SES-...` rows were cleaned up).
- **Mandatory 3-Turn Before/After:**
  - *Before:* Repeated `"कृपया स्पष्ट करा की तुम्हाला कोणती नागरी समस्या येत आहे..."` on all 3 turns.
  - *After (live HTTP):* Turn 1 → `road_damage` (`"अच्छा, समजलं. तुमच्या भागातील रस्त्यावर खड्डे आहेत. कोणत्या परिसरात ही समस्या आहे?"`, `628 ms`); Turns 2 & 3 → preserved `road_damage`, `qKey: "location"`, zero generic clarification repeats (`616 ms`, `588 ms`).
- **Automated Suites:** `test-nanded-v22.mjs` (`11/11` PASS), `test-nanded-v21.mjs` (`10/10` PASS), `test-interviewer-v2-dynamic.mjs` (PASS), `build-dataset-v3.mjs` (0 leakage PASS).

## 6. Files Created / Modified
- `V3_DATASET_AUDIT_REPORT.md` (new)
- `V3_DATASET_AND_PERFORMANCE_REPORT.md` (new)
- `scripts/build-dataset-v3.mjs` (new)
- `datasets/interviewer-v3/{train_v3.jsonl,val_v3.jsonl,test_v3.jsonl,regression_v3.jsonl,README.md}` (new)
