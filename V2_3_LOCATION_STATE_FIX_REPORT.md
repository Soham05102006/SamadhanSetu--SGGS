# Samadhan Setu AI Interviewer V2.3 — Location Extraction, State Persistence & Repeated Question Fix

**Date:** 2026-12-28  
**Branch:** `feature/virtual-interviewer-v2` (production `main` @ `951f86a` untouched; V2.3 gated behind `INTERVIEWER_VERSION=v2`)

---

## 1. Exact Root Cause
The repeated location questions and restart of complaint clarification were caused by **three interacting gaps** across Geographic Resolution, NLU, and State Persistence (not dataset size):
1. **Missing Verified Locality & Discarded Input:** `Vishnupuri` (`विष्णुपुरी`) was absent from `VERIFIED_NANDED_GEO_DICTIONARY` (`nanded-geo-resolver.ts`), and `interview-engine.ts` only wrote `slots.locality` when `confirmationStatus === "CONFIRMED"` and `geoLevel !== "DISTRICT"`. When `"विष्णुपुरी मध्ये आहे"` returned `UNRESOLVED`, `slots.locality` remained empty and the citizen's raw text was discarded.
2. **Missing Landmark Extraction & Incomplete-Fragment Override:** Landmarks like `"एसजीएस कॉलेज कडे"`, `"ग्रामपंचायत जवळ"`, `"नांदेड पंचायत समिती जवळ"`, and `"रेल्वे स्टेशन जवळ आहे"` were not extracted into structured memory, and `v2-conversation.ts` classified short replies ending in `जवळ` (`"नांदेड पंचायत समिती जवळ"`) as `incomplete_fragment`, restarting problem clarification!
3. **No Stage Progression After Locality:** `dynamic-engine.ts` lacked separate `locality_collection`, `landmark_collection`, `landmark_disambiguate`, `duration_collection`, and `impact_collection` stages backed by persistent `locationMemory`.

---

## 2. Files Changed in V2.3
- `src/lib/interviewer/types.ts` — Added `LocationMemory` (`district`, `taluka`, `locality`, `landmarks`, `raw_location_text`, `verified_location`, `location_confirmation_status`) to `GrievanceDraft`.
- `src/lib/interviewer/v2/nanded-geo-resolver.ts` — Added `Vishnupuri` (`GEO-LOC-VISHNUPURI`) and `extractLocationEntities()` to extract `district`, `taluka`, `locality` (preserving unverified candidates), and `landmarks` separately.
- `src/lib/interviewer/v2/marathi-nlu.ts` — Added support for ASR phonetic variants (`"राष्ट्रात"`, `"कट्टी"`) with calibrated confidence (`0.62`) for cautious confirmation.
- `src/lib/interviewer/v2/v2-conversation.ts` — Prevented `incomplete_fragment` from firing on location/landmark replies (`जवळ`, `कडे`, `मध्ये`, `परिसरात`, `तालुका`, `कॉलेज`, `ग्रामपंचायत`, `पंचायत`, `स्टेशन`).
- `src/lib/interviewer/v2/dynamic-engine.ts` — Implemented `locationMemory` merging, conflicting-landmark disambiguation, stage progression (`location` → `landmark` → `duration` → `impact` → `completed`), ASR confirmation (`"तुम्ही रस्त्यावर खड्डे असल्याबद्दल सांगत आहात का?"`), and `[interviewer:v2.3]` diagnostics.
- `src/lib/interviewer/interview-engine.ts` — Persisted `activeDraft.locationMemory`, `askedKeys`, refusal-to-provide-location handling, `duration`, and `impact` across requests.
- `scripts/test-nanded-v23.mjs` (new), `scripts/test-nanded-v22.mjs`, `scripts/test-interviewer-v2-dynamic.mjs`.

---

## 3. Before / After Conversation
- **Before:** `"विष्णुपुरी मध्ये आहे"` → repeated `"कोणत्या परिसरात ही समस्या आहे?"`; `"नांदेड पंचायत समिती जवळ"` → restarted `"सावकाश सांगा. नेमकी कोणती समस्या आहे..."`.
- **After (V2.3):**
  - `"बस रस्त्यात खूप खड्डे आहेत."` → `road_damage` (`potholes`), asks locality.
  - `"विष्णुपुरी मध्ये आहे."` → `locality = "Vishnupuri"` (`verified_location: true`), asks landmark: `"ठीक आहे, विष्णुपुरी परिसरात. तिथे एखादं जवळचं ठिकाण किंवा ओळखीची खूण सांगू शकाल का?"` (never repeats locality!).
  - `"एसजीएस कॉलेज कडे."` → `landmarks = ["एसजीएस कॉलेज"]`, asks duration: `"समजलं, विष्णुपुरीमधील एसजीएस कॉलेज जवळ समस्या आहे. ही समस्या किती दिवसांपासून आहे?"`.
  - `"चार महिन्यांपासून."` → `duration = "चार महिन्यांपासून"`, asks impact: `"ठीक आहे. यामुळे वाहनचालकांना किंवा नागरिकांना काही त्रास होत आहे का?"`.

---

## 4. Verification Results & Limitations
- `node scripts/test-nanded-v23.mjs` — **PASS** (`14/14` cases + expected Vishnupuri/SGS College/4-month flow)
- `node scripts/test-nanded-v22.mjs` — **PASS** (`11/11`)
- `node scripts/test-nanded-v21.mjs` — **PASS** (`10/10`)
- `node scripts/test-interviewer-v2-dynamic.mjs` — **PASS** (`0`)
- `npm.cmd run build` & `npx.cmd tsc --noEmit` — **PASS**
- **Remaining Limitations:** Live browser microphone voice testing (`mr-IN` Web Speech / physical mobile devices) and isolated staging `DATABASE_URL` separation remain to be executed manually by the user on `http://localhost:3000/citizen`.
