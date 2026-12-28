# Samadhan Setu — AI Interviewer Dataset V3 Audit & Runtime Investigation

**Date:** 2026-12-28  
**Branch:** `feature/virtual-interviewer-v2`  
**Audited Archive:** `samadhansetu_dataset.zip` (`train.jsonl`, `val.jsonl`, `test.jsonl`, `regression.jsonl`, `README.md`)

---

## Phase 1 — Dataset Audit Summary

### 1. Record Counts, JSON Validity & Schema
| File | Records | Invalid JSON | Schema Keys | Unique First-Turn Texts | Exact First-Turn Duplicates |
|---|---:|---:|---|---:|---:|
| `train.jsonl` | 12,000 | 0 | `id`, `scenario`, `messages` | 8,583 | **3,417 (28.5%)** |
| `val.jsonl` | 1,500 | 0 | `id`, `scenario`, `messages` | 1,180 | **320 (21.3%)** |
| `test.jsonl` | 1,500 | 0 | `id`, `scenario`, `messages` | 1,197 | **303 (20.2%)** |
| `regression.jsonl` | 10 | 0 | `id`, `user_turns`, `expected_intent`, `expected_subtype`, `must_not_next_action` | 1 (`reg-1..7` share Turn 1) | 9 |

### 2. Template Cloning & Language Quality Issues
- As noted in the archive `README.md`, all 15,000 conversations are combinatorially generated from **13 subtypes × 6 base phrasings**, resulting in `3,417` exact first-turn duplicates in `train.jsonl` alone.
- Unnatural code-switching artifacts appear from mechanical concatenation of Marathi openers/closers with Hindi clauses, e.g. `"ऐका ना, hamare area mein street light nahi jal rahi हो"` (Marathi particle `हो` appended to Hindi).

### 3. Intent & Subtype Distribution (`train.jsonl`)
- `road_damage`: **4,217** (`35.1%`) — `road_general` (1,434), `pothole` (1,045), `incomplete_road` (1,017), `road_waterlogging` (721)
- `water_supply`: **2,163** (`18.0%`) — `pipe_leak` (721), `dirty_water` (721), `no_water` (721)
- `drainage`: **2,142** (`17.9%`) — `drain_blocked` (714), `open_manhole` (714), `drain_overflow` (714)
- `garbage`: **1,428** (`11.9%`) — `garbage_pile` (714), `garbage_not_collected` (714)
- `unknown`: **1,333** (`11.1%`) — `null` subtype
- `streetlight`: **717** (`6.0%`) — `streetlight_off` (717)

### 4. Split Leakage & Missing Scenarios
- **Train/Eval Leakage:** `6` first-turn user texts in `val.jsonl` and `6` in `test.jsonl` overlap exactly with `train.jsonl` (vague/unclear turns).
- **Missing Scenarios:** `0` multi-grievance conversations, `0` emergency hazards (`112`), `0` humor/sarcasm/off-topic turns, `0` stuttering/hesitation turns, `0` `"I already told you"` repetition frustration turns, `0` landmark-only references, and `0` non-location demonstrative guards (`"ही समस्या खूप दिवसांपासून आहे"`).

---

## Phase 2 — Runtime Root-Cause Investigation
The previous production failure on `"हो आमचा एरिया मध्ये खड्डे खूप आहे रस्त्यात"` → `"रस्त्या ची सुविधा बरोबर नाही"` → `"रस्ते बरोबर नाही आमचे एरियामध्ये"` was **not** caused by insufficient dataset size:
1. V1 `evaluateDomainGuard()` (`src/lib/interviewer/domain-guard.ts`) lacked inflected/spaced Marathi road forms (`रस्त्यात`, `रस्त्या ची`, `रस्ते`) and overrode the turn with `CLARIFICATION_PROMPTS.mr`.
2. V2.1 `interview-engine.ts` fell through to V1 `evaluateDomainGuard()` whenever `grievance_identified === true`.
3. V2.2 resolved this by adding `marathi-nlu.ts`, context retention in `dynamic-engine.ts`, and direct V2 turn handling in `interview-engine.ts`.
