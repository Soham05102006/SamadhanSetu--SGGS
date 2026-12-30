# Samadhan Setu — Advanced Policy Governance Architecture

## 1. Overview
The Advanced Policy Governance module extends Samadhan Setu's E1 Live Policy & Schema Engine on branch `feature/advanced-policy-governance` without duplicating existing routing, SLA, or grievance workflows.

## 2. Architecture Diagram

```mermaid
flowchart TB
  UI["PolicyManagementPanel.tsx (7 Governance Tabs)"] --> API["/api/admin/policies (ADMIN RBAC + no-store)"]
  API --> CORE["Core Lifecycle: version-service, validator, manifest, diff, governance, activation, rollback"]
  API --> AI["6 Governance Intelligence Engines"]
  AI --> P1["policy-impact-predictor.ts (Read-only Historical Replay)"]
  AI --> P2["citizen-impact-preview.ts (Zero-PII Geo Aggregation + Leaflet)"]
  AI --> P3["policy-fairness-detector.ts (Stratified Urban/Rural Equity)"]
  AI --> P4["policy-guardian.ts (Opt-In Safety Monitor + Lock 810202602)"]
  AI --> P5["policy-digital-twin.ts (7/30/90d Read-Only Simulator)"]
  AI --> P6["policy-timeline.ts (Immutable Audit Timeline)"]
  CORE --> DB["PostgreSQL (policy_versions, policy_approval_requests, policy_decision_records, policy_activation_logs, system_settings, policy_digital_twin_scenarios)"]
  AI --> DB
```

## 3. Database Schema & Migrations
- [20261230_advanced_policy_governance.sql](file:///c:/Users/sneha/Desktop/SamadhanSetu1/SamadhanSetu--SGGS/supabase/migrations/20261230_advanced_policy_governance.sql): Extends `policy_versions` with manifest, file hashes, risk level, approval, scheduling, rollout mode/percentage, and rollback metadata; adds `policy_approval_requests`, `policy_decision_records`, and `sla_holidays`.
- [20261230_z_policy_governance_ai.sql](file:///c:/Users/sneha/Desktop/SamadhanSetu1/SamadhanSetu--SGGS/supabase/migrations/20261230_z_policy_governance_ai.sql): Adds `policy_digital_twin_scenarios` (with RLS enabled and `anon`/`authenticated` privileges revoked) and performance indexes on `grievances(broad_location_taluka, category_id, status)` and `grievances(policy_version_id, created_at DESC)`.
- Reuses `system_settings` (`setting_key = 'policy_guardian_config'`) for Guardian configuration and `policy_activation_logs` for immutable audit events.

## 4. E1–E7 Compatibility
- All policy activations, rollbacks, and Guardian auto-rollbacks coordinate through PostgreSQL transaction advisory lock `810202602`.
- Digital Twin, Impact Predictor, Citizen Impact Preview, and Fairness Detector execute strictly read-only `SELECT` queries and never mutate `grievances`, `staff_tasks`, `notifications`, or `policy_decision_records`.
