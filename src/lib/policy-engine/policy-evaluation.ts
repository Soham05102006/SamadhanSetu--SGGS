import crypto from "node:crypto";
import { getDb, type DbClient } from "@/lib/db";
import type { SessionContext } from "@/lib/types";
import type {
  ActivePolicySnapshot,
  PolicyCategoryInput,
  PolicyFieldInput,
  PolicyLocalRuleInput,
} from "./policy-types";
import { getActivePolicySnapshot } from "./policy-version-service";

export interface AnswerValidationResult {
  valid: boolean;
  missingFields: string[];
  invalidFields: Array<{ field_id: string; message: string }>;
  normalizedAnswers: Record<string, unknown>;
}

export function computeCalendarDueDate(submissionDate: string, slaDays: number): string {
  const base = /^\d{4}-\d{2}-\d{2}/.test(submissionDate)
    ? submissionDate.slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const dt = new Date(`${base}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return base;
  dt.setUTCDate(dt.getUTCDate() + Math.max(1, slaDays));
  return dt.toISOString().slice(0, 10);
}

export function validatePolicyAnswers(
  rawAnswers: Record<string, unknown>,
  requiredFieldIds: string[],
  fieldDefs: PolicyFieldInput[]
): AnswerValidationResult {
  const fieldMap = new Map(fieldDefs.map((f) => [f.field_id, f]));
  const missingFields: string[] = [];
  const invalidFields: Array<{ field_id: string; message: string }> = [];
  const normalizedAnswers: Record<string, unknown> = {};

  // Preserve any valid extra answers already entered by the citizen
  for (const [k, v] of Object.entries(rawAnswers || {})) {
    if (v !== undefined) normalizedAnswers[k] = v;
  }

  for (const fid of requiredFieldIds) {
    const def = fieldMap.get(fid);
    const val = rawAnswers?.[fid];

    if (val === undefined || val === null || (typeof val === "string" && val.trim() === "")) {
      missingFields.push(fid);
      continue;
    }

    if (!def) continue;

    if (def.type === "text") {
      if (typeof val !== "string" || val.trim().length === 0) {
        invalidFields.push({ field_id: fid, message: `${def.prompt} must be non-empty text.` });
      } else {
        normalizedAnswers[fid] = val.trim();
      }
    } else if (def.type === "integer") {
      const num = typeof val === "number" ? val : Number(String(val).trim());
      if (!Number.isInteger(num)) {
        invalidFields.push({ field_id: fid, message: `${def.prompt} must be a whole number.` });
        continue;
      }
      if (def.constraint) {
        const m = def.constraint.match(/^(-?\d+)\.\.(-?\d+)$/);
        if (m) {
          const min = Number(m[1]);
          const max = Number(m[2]);
          if (num < min || num > max) {
            invalidFields.push({
              field_id: fid,
              message: `${def.prompt} must be between ${min} and ${max}.`,
            });
            continue;
          }
        }
      }
      normalizedAnswers[fid] = num;
    } else if (def.type === "boolean") {
      if (typeof val === "boolean") {
        normalizedAnswers[fid] = val;
      } else if (typeof val === "string" && (val.toLowerCase() === "true" || val.toLowerCase() === "false")) {
        normalizedAnswers[fid] = val.toLowerCase() === "true";
      } else {
        invalidFields.push({ field_id: fid, message: `${def.prompt} must be true or false.` });
      }
    } else if (def.type === "enum") {
      const choices = def.constraint.split("|").map((s) => s.trim()).filter(Boolean);
      const strVal = String(val).trim();
      if (choices.length > 0 && !choices.includes(strVal)) {
        invalidFields.push({
          field_id: fid,
          message: `${def.prompt} must be one of: ${choices.join(", ")}.`,
        });
      } else {
        normalizedAnswers[fid] = strVal;
      }
    }
  }

  return {
    valid: missingFields.length === 0 && invalidFields.length === 0,
    missingFields,
    invalidFields,
    normalizedAnswers,
  };
}

export interface EffectivePolicyResolution {
  versionId: string;
  category: PolicyCategoryInput;
  departmentId: string;
  departmentName: string;
  slaDays: number;
  requireReview: boolean;
  requiredFields: string[];
  evidenceMode: string;
  escalationHours: string;
  matchedLocalRule: boolean;
}

function buildResolution(
  snapshot: ActivePolicySnapshot,
  cat: PolicyCategoryInput,
  localRule: PolicyLocalRuleInput | undefined,
  deptName: string
): EffectivePolicyResolution {
  const departmentId = localRule ? localRule.department_id : cat.responsible_department_id;
  const slaDays = localRule ? localRule.sla_days : cat.sla_days;
  const masterRequiresReview = cat.sensitive || cat.identity_hiding || !cat.auto_resolution_allowed;
  const requireReview = masterRequiresReview || Boolean(localRule?.require_review);
  return {
    versionId: snapshot.version.version_id,
    category: cat,
    departmentId,
    departmentName: deptName,
    slaDays,
    requireReview,
    requiredFields: cat.required_fields,
    evidenceMode: cat.evidence_mode || "standard",
    escalationHours: cat.escalation_hours || "24|12",
    matchedLocalRule: Boolean(localRule),
  };
}

/**
 * Pre-indexes a policy snapshot into O(1) lookup Maps for batch/simulation/prediction loops.
 */
export function createPolicyRuleResolver(
  snapshot: ActivePolicySnapshot
): (categoryId: string, taluka?: string | null) => EffectivePolicyResolution | null {
  const catMap = new Map(snapshot.categories.map((c) => [c.category_id, c]));
  const deptMap = new Map(snapshot.departments.map((d) => [d.department_id, d.department_name]));
  const localMap = new Map<string, PolicyLocalRuleInput>();
  for (const r of snapshot.localRules) {
    localMap.set(`${r.category_id}::${r.taluka.trim().toLowerCase()}`, r);
  }
  return (categoryId: string, taluka?: string | null) => {
    const cat = catMap.get(categoryId);
    if (!cat) return null;
    const normTaluka = (taluka ?? "").trim().toLowerCase();
    const localRule = normTaluka ? localMap.get(`${categoryId}::${normTaluka}`) : undefined;
    const departmentId = localRule ? localRule.department_id : cat.responsible_department_id;
    const deptName = deptMap.get(departmentId) ?? cat.responsible_department;
    return buildResolution(snapshot, cat, localRule, deptName);
  };
}

export function resolveEffectivePolicyRule(
  snapshot: ActivePolicySnapshot,
  categoryId: string,
  taluka?: string | null
): EffectivePolicyResolution | null {
  const cat = snapshot.categories.find((c) => c.category_id === categoryId);
  if (!cat) return null;

  const normTaluka = (taluka ?? "").trim().toLowerCase();
  const localRule = normTaluka
    ? snapshot.localRules.find(
        (r) => r.category_id === categoryId && r.taluka.trim().toLowerCase() === normTaluka
      )
    : undefined;

  const departmentId = localRule ? localRule.department_id : cat.responsible_department_id;
  const dept = snapshot.departments.find((d) => d.department_id === departmentId);
  return buildResolution(snapshot, cat, localRule, dept?.department_name ?? cat.responsible_department);
}

export interface OpenCaseReevaluationResult {
  policyVersionId: string;
  evaluatedCount: number;
  updatedCount: number;
  needsInfoCount: number;
  unchangedCount: number;
}

/**
 * Controlled, separately auditable open-grievance re-evaluation under the active policy.
 * - Preserves grievance_id, submission_date, created_at, E3 staff_tasks, E7 escalation timers/reopen_count, and work orders.
 * - Computes due_date from the ORIGINAL submission_date + effective SLA days.
 * - Requests missing newly-required fields without discarding existing answers.
 */
export async function reevaluateOpenGrievancesUnderActivePolicy(
  session: SessionContext,
  dbOverride?: DbClient
): Promise<OpenCaseReevaluationResult> {
  if (session.role !== "ADMIN") {
    throw new Error("Forbidden: ADMIN role required to re-evaluate open grievances.");
  }

  const db = dbOverride ?? (await getDb());
  const nowIso = new Date().toISOString();
  return db.transaction(async (tx) => {
    // Share the policy-lifecycle lock (810202602) with activation & rollback so active policy cannot change mid-evaluation
    await tx.get("SELECT pg_advisory_xact_lock(810202602) as locked");

    const snapshot = await getActivePolicySnapshot(tx);
    if (!snapshot) {
      throw new Error("No active policy snapshot available.");
    }

    const openRows = await tx
      .prepare(
        `SELECT grievance_id, category_id, department_id, broad_location_taluka, submission_date,
                sla_days, due_date, status, routing_mode, answers_json, missing_fields_json,
                completeness_status, policy_version_id, evidence_mode, escalation_hours
         FROM grievances
         WHERE status NOT IN ('Resolved', 'Closed', 'Quarantined')
           AND is_quarantined = 0
         ORDER BY submission_date ASC`
      )
      .all<Record<string, unknown>>();

    let updatedCount = 0;
    let needsInfoCount = 0;
    let unchangedCount = 0;

    for (const row of openRows) {
      const grievanceId = String(row.grievance_id);
      const categoryId = String(row.category_id);
      const taluka = String(row.broad_location_taluka ?? "");
      const resolution = resolveEffectivePolicyRule(snapshot, categoryId, taluka);
      if (!resolution) {
        unchangedCount += 1;
        continue;
      }

      const submissionDate = String(row.submission_date);
      const nextDueDate = computeCalendarDueDate(submissionDate, resolution.slaDays);

      let existingAnswers: Record<string, unknown> = {};
      try {
        existingAnswers = JSON.parse(String(row.answers_json || "{}")) as Record<string, unknown>;
      } catch {
        existingAnswers = {};
      }

      const ansCheck = validatePolicyAnswers(
        existingAnswers,
        resolution.requiredFields,
        snapshot.fields
      );
      const nextMissing = [
        ...ansCheck.missingFields,
        ...ansCheck.invalidFields.map((x) => x.field_id),
      ];
      const nextCompleteness = nextMissing.length > 0 ? "NEEDS_INFO" : "COMPLETE";
      const nextRouting = resolution.requireReview ? "HUMAN_REVIEW" : String(row.routing_mode);

      const changed =
        String(row.department_id) !== resolution.departmentId ||
        Number(row.sla_days) !== resolution.slaDays ||
        String(row.due_date ?? "") !== nextDueDate ||
        String(row.policy_version_id ?? "") !== snapshot.version.version_id ||
        String(row.evidence_mode ?? "") !== resolution.evidenceMode ||
        String(row.escalation_hours ?? "") !== resolution.escalationHours ||
        String(row.completeness_status ?? "") !== nextCompleteness ||
        String(row.routing_mode ?? "") !== nextRouting;

      if (!changed) {
        unchangedCount += 1;
        continue;
      }

      await tx.run(
        `UPDATE grievances
         SET department_id = ?,
             sla_days = ?,
             due_date = ?,
             policy_version_id = ?,
             evidence_mode = ?,
             escalation_hours = ?,
             routing_mode = ?,
             completeness_status = ?,
             missing_fields_json = ?,
             updated_at = ?
         WHERE grievance_id = ?`,
        resolution.departmentId,
        resolution.slaDays,
        nextDueDate,
        snapshot.version.version_id,
        resolution.evidenceMode,
        resolution.escalationHours,
        nextRouting,
        nextCompleteness,
        JSON.stringify(nextMissing),
        nowIso,
        grievanceId
      );

      if (nextMissing.length > 0) {
        needsInfoCount += 1;
      }
      updatedCount += 1;

      await tx.run(
        `INSERT INTO audit_events (
          event_id, grievance_id, actor_type, actor_role, actor_name,
          model_name, confidence, action, explanation, evidence_json,
          policy_rationale, created_at
        ) VALUES (?, ?, 'SYSTEM', 'ADMIN', ?, NULL, NULL, 'POLICY_REEVALUATION', ?, ?, ?, ?)`,
        `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        grievanceId,
        session.actorName,
        `Re-evaluated open case under policy ${snapshot.version.version_id}: dept=${resolution.departmentId}, sla=${resolution.slaDays}d (due ${nextDueDate} from original ${submissionDate}).`,
        JSON.stringify(
          nextMissing.length > 0
            ? [`Missing fields requested: ${nextMissing.join(", ")}`]
            : ["All active policy fields satisfied"]
        ),
        `Controlled open-case policy re-evaluation (${snapshot.version.version_id}) preserving original submission date and case history.`,
        nowIso
      );
    }

    await tx.run(
      `INSERT INTO policy_activation_logs (
        log_id, action_type, from_version_id, to_version_id, actor_user_id, actor_name, summary, details_json, created_at
      ) VALUES (?, 'OPEN_CASE_REEVALUATION', NULL, ?, ?, ?, ?, ?, ?)`,
      `PLOG-${crypto.randomUUID().slice(0, 10).toUpperCase()}`,
      snapshot.version.version_id,
      session.userId ?? null,
      session.actorName,
      `Re-evaluated ${openRows.length} open grievances under ${snapshot.version.version_id}: ${updatedCount} updated, ${needsInfoCount} need additional info.`,
      JSON.stringify({
        evaluatedCount: openRows.length,
        updatedCount,
        needsInfoCount,
        unchangedCount,
      }),
      nowIso
    );

    return {
      policyVersionId: snapshot.version.version_id,
      evaluatedCount: openRows.length,
      updatedCount,
      needsInfoCount,
      unchangedCount,
    };
  });
}
