# Samadhan Setu Virtual Interviewer V2.2 — Nanded Colloquial Marathi & Context Retention Report

**Branch:** `feature/virtual-interviewer-v2` (V1 production on `main` @ `951f86a` untouched; V2.2 gated behind `INTERVIEWER_VERSION=v2`)

---

## 1. Root Cause of Repeated Generic Clarification
1. **Stale Local Build:** The previously running local server (`task-8579`) was serving an older `.next` build prior to V2.1/V2.2.
2. **V1 `evaluateDomainGuard()` Override:** Even after `evaluateDynamicTurnV2()` ran, when `grievance_identified === true`, `interview-engine.ts` fell through to V1 `evaluateDomainGuard()`, where `CIVIC_DOMAIN_REGEX` matched `"रस्ता"` but missed inflected/colloquial forms like `"रस्त्यात"`, `"रस्त्या ची"`, `"रस्ते"`, `"रोडची"`, triggering `CLARIFICATION_PROMPTS.mr` (`"कृपया स्पष्ट करा की तुम्हाला कोणती नागरी समस्या येत आहे..."`).
3. **Spacing & Semantic Gaps:** `"रस्त्या ची सुविधा बरोबर नाही"` (space before `ची`) and `"रस्ते बरोबर नाही आमचे एरियामध्ये"` lacked subtype/semantic recognition, and `drainage` (`नालीचं पाणी`) was previously checked after `water_supply` (`पाणी`).

---

## 2. Files Changed in V2.2
- `src/lib/interviewer/v2/marathi-nlu.ts` (new) — Colloquial Marathi spacing normalization (`रस्त्या ची` → `रस्त्याची`), semantic road/water/drainage/streetlight/garbage classification, road subtypes (`potholes`, `broken_road`, `incomplete_construction`, `damaged_footpath`, `road_waterlogging`), impact detection, and `drainage`-before-`water_supply` precedence.
- `src/lib/interviewer/v2/dynamic-engine.ts` — Context retention across turns, repeated clarification guard, natural varied Marathi responses, ambiguous-opening guard, and privacy-safe `diagnostics` metadata.
- `src/lib/interviewer/interview-engine.ts` — Persists V2 category, subtype, impact, description, and verified location across turns, logs `[interviewer:v2]` diagnostics, and routes V2 turns directly without falling back to V1 `CLARIFICATION_PROMPTS.mr`.
- `scripts/test-nanded-v22.mjs` (new), `scripts/test-nanded-v21.mjs`, `scripts/test-interviewer-v2-dynamic.mjs`.

---

## 3. Before / After Transcript (Mandatory Bug Case)
- **Before:**
  - Citizen: `"हो आमचा एरिया मध्ये खड्डे खूप आहे रस्त्यात"` → AI: `"कृपया स्पष्ट करा की तुम्हाला कोणती नागरी समस्या येत आहे—उदा. पाणीपुरवठा, पथदिवा, रस्ता, गटार किंवा इतर कोणती सार्वजनिक सुविधा?"`
  - Citizen: `"रस्त्या ची सुविधा बरोबर नाही"` → AI: Same generic clarification.
  - Citizen: `"रस्ते बरोबर नाही आमचे एरियामध्ये"` → AI: Same generic clarification.
- **After (V2.2):**
  - Citizen: `"हो आमचा एरिया मध्ये खड्डे खूप आहे रस्त्यात"` → `road_damage` (`potholes`) → AI: `"अच्छा, समजलं. तुमच्या भागातील रस्त्यावर खड्डे आहेत. कोणत्या परिसरात ही समस्या आहे?"`
  - Citizen: `"रस्त्या ची सुविधा बरोबर नाही"` → Preserves `road_damage` (`potholes`), no generic clarification repeat.
  - Citizen: `"रस्ते बरोबर नाही आमचे एरियामध्ये"` → Preserves `road_damage`, no generic clarification repeat.

---

## 4. Verification Results & Limitations
- `node scripts/test-nanded-v22.mjs` — **PASS** (`11/11`: Part 1 3-turn bug conversation, Tests 1–10, and `"नालीचं पाणी रोडवर येतंय."` → `drainage`)
- `node scripts/test-nanded-v21.mjs` — **PASS** (`10/10` Nanded geo & `"ही"` rejection tests)
- `node scripts/test-interviewer-v2-dynamic.mjs` — **PASS** (incomplete Cases 1–8, context memory, low-conf ASR, V1 isolation)
- `npm.cmd run build` — **PASS** (`67/67` static pages)
- `npx.cmd tsc --noEmit` — **PASS** (`0` errors)
- **Remaining Limitations:** Physical mobile microphone / Android & iOS browser voice tests and isolated staging `DATABASE_URL` separation remain to be executed before any production release.
