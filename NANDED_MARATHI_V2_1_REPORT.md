# Samadhan Setu V2.1 — Nanded Marathi Understanding & Verified Location Extraction

**Branch:** `feature/virtual-interviewer-v2` (V1 production on `main` @ `951f86a` untouched; V2.1 gated behind `INTERVIEWER_VERSION=v2`)

---

## 1. Root Cause of `"Ward / Locality: ही"` Bug
- In `src/lib/interviewer/interview-engine.ts`, when `currentQuestionKey === "location"` (or when LLM structured `field_updates.locality` returned an unverified token), the engine assigned `activeDraft.slots.locality = loc.locality ?? text` without validating against verified Nanded geographic records or filtering Marathi demonstratives/fillers (`"ही"`, `"हे"`, `"अहो"`, `"म्हणजे"`, `"एरिया"`).
- As a result, a Marathi sentence like `"ही समस्या खूप दिवसांपासून आहे"` or conversational filler `"ही"` could be persisted directly into `slots.locality` and rendered as a confirmed Ward / Locality.

---

## 2. Implemented Solution
1. **Verified Nanded Geographic Entity Resolution Engine (`src/lib/interviewer/v2/nanded-geo-resolver.ts`):**
   - Built from verified Samadhan Setu data (`SAMPLE_TALUKAS` in `src/lib/triage.ts` and `NANDED_WARDS_GEOJSON` in `src/lib/nanded-gis.ts`).
   - Strips Marathi/Hindi locative postpositions (`-मध्ये`, `-मधील`, `-जवळ`, `-च्या`, `-में`), blocks ordinary conversational demonstratives (`ही`, `हे`, `हो`, `अहो`, `अरे`, `म्हणजे`, `इथे`, `तिथे`, `आमच्या`, `तुमच्या`), and resolves exact/alias matches (`CONFIRMED`), landmark references (`LANDMARK_REFERENCE`), and phonetic/fuzzy candidates (`NEEDS_CONFIRMATION` — never auto-confirmed).
   - Retains full `LocationProvenance` (`originalSpokenText`, `extractedCandidate`, `canonicalGeoId`, `geoLevel`, `matchingMethod`, `entityDetectionConfidence`, `geoMatchConfidence`, `confirmationStatus`).
2. **Nanded Colloquial Marathi & Code-Switched NLU (`src/lib/interviewer/v2/dynamic-engine.ts`, `src/lib/interviewer/interview-engine.ts`):**
   - Understands colloquial Nanded Marathi, Marathi-Hindi, Marathi-English, and tri-lingual code-switching (`"आमच्या एरियात पाणी नाही येत."`, `"भाई, आमच्या एरियात light बंद आहे."`, `"रोडवर खूप खड्डे आहेत."`, `"नाली जाम झाली आहे."`).
   - Enforces verified-only `slots.locality` persistence in `interview-engine.ts` when `INTERVIEWER_VERSION=v2`.
3. **Nanded Marathi Conversation Dataset (`datasets/interviewer-v2/nanded_marathi_train.jsonl`, `nanded_marathi_eval.jsonl`):**
   - Generated via `scripts/generate-nanded-marathi-v21.mjs`: **12,000** training examples + **3,600** held-out evaluation examples (**15,600** total, strictly disjoint, text-only).

---

## 3. Verification Results
- `node scripts/test-nanded-v21.mjs` — **PASS** (10/10 exact regression tests: `"ही"` rejected, `"आमच्या एरियात पाणी नाही येत."`, `"वजीराबादमध्ये पाणी नाही."` → `Vazirabad`/`NWMC-W02`, `"रस्ता साफ नाही. रस्त्यावर मोठे खड्डे आहेत."` → `road_damage`/no location, `"भाई, आमच्या एरियात light बंद आहे."`, hospital landmark cue, phonetic `"वजीराबाथ"` confirmation, unknown locality not invented, location correction, tri-lingual mixing).
- `node scripts/test-interviewer-v2-dynamic.mjs` — **PASS**
- `node scripts/eval-interviewer-v2.mjs` — **PASS**
- `node scripts/validate-shcvb-v2.mjs` — **PASS** (`1,532` records)
- `node scripts/validate-dataset.mjs` — **PASS** (V1 dataset untouched)
- `npm.cmd run build` & `npx.cmd tsc --noEmit` — **PASS**
