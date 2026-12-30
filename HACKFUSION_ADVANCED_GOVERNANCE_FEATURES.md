# Samadhan Setu — Advanced Policy Governance Features

## Core Governance Enhancements
1. **7-State Lifecycle:** `DRAFT`, `VALIDATED`, `APPROVED`, `SCHEDULED`, `ACTIVE`, `ARCHIVED`, `ROLLED_BACK` (+ `INVALID` for rejected uploads). Uploading always creates `DRAFT` only.
2. **Canonical SHA-256 Manifest:** Deterministic row sorting, NFC/whitespace normalization, per-file SHA-256 hashes, package hash, and duplicate-content detection (`policy-manifest.ts`).
3. **Clear Policy Comparison:** Explicit `"Comparing <New> (new policy) against <Old> (old policy)"` diff with old/new department, SLA, evidence, priority, human review, production impact, risk level, filters, and CSV/Print export (`policy-diff.ts`).
4. **Semantic Validation:** Inactive/orphan departments, conflicting local rules, negative/unsafe critical SLAs, sensitive human-review protection, multilingual EN/HI/MR labels, and escalation windows (`policy-validator.ts`).
5. **Working-Day SLA & Explainable Routing:** Weekend/holiday/pause-aware SLA (`sla-engine.ts`), `policy_decision_records` persistence, and `"Why was this complaint routed here?"` in `ComplaintDetailModal.tsx`.

## Six AI-Powered Governance Features
1. **AI Policy Impact Predictor (`policy-impact-predictor.ts`):** Counterfactual replay over up to 500 historical grievances (non-PII), estimating workload delta, SLA breach probability before/after, resolution shift, confidence heuristic, methodology, limitations, and `insufficientData` warnings (`< 10` records).
2. **Citizen Impact Preview (`citizen-impact-preview.ts` + `GovernanceMapView.tsx`):** Area breakdowns by taluka/ward/locality, verified GPS vs. centroid counts, ~1.1 km coordinate precision reduction, `< 3` cluster suppression, and Leaflet map.
3. **AI Policy Fairness & Bias Detector (`policy-fairness-detector.ts`):** Stratified urban (`Nanded`) vs. rural taluka comparison within identical `(category_id, priority)` pairs with minimum sample size (`>= 5` default) and evidence-backed alerts. Never auto-modifies policies.
4. **Automatic Policy Rollback Guardian (`policy-guardian.ts`):** Disabled by default (`autoRollbackEnabled: false`); supports opt-in thresholds, observation window, minimum sample size (`20` default), emergency disable, and idempotent rollback under advisory lock `810202602`. *Requires an external scheduler/cron for autonomous background execution.*
5. **Policy Digital Twin (`policy-digital-twin.ts`):** Read-only 7/30/90-day scenario simulator with SLA overrides, volume/capacity multipliers, and saved scenario comparisons.
6. **Policy Explainability Timeline (`policy-timeline.ts`):** Vertical audit timeline distinguishing `SYSTEM` vs. `ADMIN` events from real DB logs, disclosing missing historical records without fabrication, with filters and CSV export.
