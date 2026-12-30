# Samadhan Setu — Advanced Policy Governance API Reference

All endpoints are served by [src/app/api/admin/policies/route.ts](file:///c:/Users/sneha/Desktop/SamadhanSetu1/SamadhanSetu--SGGS/src/app/api/admin/policies/route.ts) and enforce `session.isAuthenticated && session.role === "ADMIN"` (`403 Forbidden` otherwise) with `Cache-Control: no-store`.

## GET `/api/admin/policies`
- **Default:** Returns `{ environment, activeVersionId, versions, logs, approvalRequests, monitoring }`.
- **`?preview=<newId>&against=<oldId>`** (optional `&export=csv`): Returns `DetailedPolicyDiff` or downloadable CSV.
- **`?fairness=1&minSample=5`:** Returns `PolicyFairnessReport`.
- **`?timeline=1&versionId=&actor=&eventType=&from=&to=`** (optional `&export=csv`): Returns `PolicyTimelineResult` or downloadable CSV.
- **`?guardian=1`:** Returns `{ config: PolicyGuardianConfig }`.
- **`?digitalTwin=1`:** Returns `{ scenarios: SavedDigitalTwinScenario[] }`.

## POST `/api/admin/policies`
- `UPLOAD_VALIDATE`: Uploads 4 CSVs as `DRAFT` (or `INVALID`).
- `VALIDATE_POLICY`: Transitions `DRAFT -> VALIDATED` (or `INVALID`).
- `SUBMIT_APPROVAL` / `REVIEW_APPROVAL`: Approval workflow (`APPROVE`, `REJECT`, `REQUEST_CHANGES`), enforcing separation of duties on `CRITICAL` policies.
- `SCHEDULE_ACTIVATION`: Schedules activation timestamp.
- `CONFIGURE_ROLLOUT`: Sets `FULL`, `SHADOW`, or `CANARY` (`5%`/`25%`/`100%`).
- `ACTIVATE` / `ROLLBACK` / `ROLLBACK_PREVIOUS` / `REEVALUATE_OPEN`: Lifecycle execution under advisory lock `810202602`.
- `SIMULATE_SINGLE` / `SIMULATE_BATCH`: Counterfactual single/batch simulation.
- `PREDICT_IMPACT`: Returns `PolicyImpactPrediction`.
- `CITIZEN_IMPACT_PREVIEW`: Returns `CitizenImpactPreviewResult` (non-PII, privacy-aggregated).
- `GUARDIAN_CONFIGURE` / `GUARDIAN_EMERGENCY_DISABLE` / `GUARDIAN_EVALUATE`: Configures or evaluates Safety Guardian.
- `DIGITAL_TWIN_RUN` / `DIGITAL_TWIN_SAVE`: Runs or persists read-only Digital Twin scenarios.
