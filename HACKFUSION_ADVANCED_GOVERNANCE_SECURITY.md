# Samadhan Setu — Advanced Policy Governance Security Controls

## 1. Authentication & Authorization (RBAC)
- Every route in [src/app/api/admin/policies/route.ts](file:///c:/Users/sneha/Desktop/SamadhanSetu1/SamadhanSetu--SGGS/src/app/api/admin/policies/route.ts) and every privileged engine function (`predictPolicyImpact`, `generateCitizenImpactPreview`, `analyzePolicyFairness`, `getGuardianConfig`, `updateGuardianConfig`, `evaluatePolicyGuardian`, `runPolicyDigitalTwin`, `saveDigitalTwinScenario`, `listDigitalTwinScenarios`, `getPolicyExplainabilityTimeline`) enforces `session.isAuthenticated && session.role === "ADMIN"` server-side.
- Non-admin or unauthenticated requests receive `403 Forbidden`.

## 2. Separation of Duties
- In `reviewPolicyApproval` ([policy-governance.ts](file:///c:/Users/sneha/Desktop/SamadhanSetu1/SamadhanSetu--SGGS/src/lib/policy-engine/policy-governance.ts)), the uploader/creator (`uploaded_by === actorId`) cannot approve a `CRITICAL` policy change.
- `activatePolicyVersion` rejects `CRITICAL` policies unless `approval_status === "APPROVED"`.

## 3. Citizen PII & Geographic Privacy
- `policy-impact-predictor.ts`, `citizen-impact-preview.ts`, `policy-fairness-detector.ts`, `policy-digital-twin.ts`, and `policy-timeline.ts` never select or return `citizen_name`, `citizen_contact`, or `citizen_user_id`.
- `citizen-impact-preview.ts` reduces coordinate precision to 2 decimal places (~1.1 km grid cells) and suppresses any map cluster with `< 3` complaints (`MIN_MAP_CLUSTER_SIZE = 3`).

## 4. Database & Concurrency Safeguards
- `ENABLE ROW LEVEL SECURITY` is enabled on all governance tables (`policy_versions`, `policy_approval_requests`, `policy_decision_records`, `sla_holidays`, `policy_digital_twin_scenarios`), with `anon` and `authenticated` privileges explicitly revoked on `policy_digital_twin_scenarios`.
- Policy activation, rollback, and Guardian evaluation coordinate under PostgreSQL transaction advisory lock `810202602`, preventing concurrent or duplicate rollbacks.
- Digital Twin and Impact Predictor execute strictly read-only `SELECT` queries against `grievances`.
