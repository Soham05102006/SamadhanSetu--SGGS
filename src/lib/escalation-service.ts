import crypto from "node:crypto";
import { canAccessGrievance, getEffectiveDeptScope } from "./auth";
import type { DbClient } from "./db";
import { getDb } from "./db";
import { invalidateAllOperationalCaches } from "./server-cache";
import type { SessionContext } from "./types";

const CLOCK_SETTING_KEY = "e7_simulated_clock_offset_hours";

export const LEVEL_LABELS: Record<number, string> = {
  1: "Level 1 • Duty Officer",
  2: "Level 2 • Supervisor (Category Grievance Officer)",
  3: "Level 3 • Senior Officer",
};

export interface SimulatedClockState {
  offsetHours: number;
  realNowIso: string;
  effectiveNowIso: string;
  isSimulated: boolean;
}

export interface GrievanceEscalationRecord {
  escalation_id: string;
  grievance_id: string;
  trigger_key: string;
  trigger_type: "DISPUTE" | "REOPEN" | "SLA_MISSED";
  from_level: number;
  to_level: number;
  from_owner_user_id: string | null;
  to_owner_user_id: string | null;
  from_owner_name: string | null;
  to_owner_name: string | null;
  previous_deadline_at: string | null;
  next_deadline_at: string | null;
  original_submission_date: string;
  original_age_days: number;
  reason: string;
  flagged_human_intervention: boolean;
  triggered_at: string;
}

export async function getSimulatedClockState(dbClient?: DbClient): Promise<SimulatedClockState> {
  const db = dbClient ?? (await getDb());
  const row = await db
    .prepare("SELECT setting_value FROM system_settings WHERE setting_key = ?")
    .get<{ setting_value: string }>(CLOCK_SETTING_KEY);
  const rawOffset = Number(row?.setting_value ?? 0);
  const offsetHours = Number.isFinite(rawOffset) ? rawOffset : 0;
  const realNow = new Date();
  const effectiveNow = new Date(realNow.getTime() + offsetHours * 3600_000);
  return {
    offsetHours,
    realNowIso: realNow.toISOString(),
    effectiveNowIso: effectiveNow.toISOString(),
    isSimulated: offsetHours !== 0,
  };
}

export async function advanceSimulatedClock(session: SessionContext, addHours: number) {
  if (session.role === "CITIZEN" || !session.isAuthenticated) {
    return { ok: false as const, error: "Forbidden: staff or Admin role required.", httpStatus: 403 as const };
  }
  const delta = Number(addHours);
  if (!Number.isFinite(delta) || delta <= 0 || delta > 2160) {
    return { ok: false as const, error: "addHours must be between 1 and 2160.", httpStatus: 400 as const };
  }
  const db = await getDb();
  const curr = await getSimulatedClockState(db);
  const nextOffset = curr.offsetHours + delta;
  const nowIso = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO system_settings (setting_key, setting_value, category, description, updated_by, updated_at)
       VALUES (?, ?, 'DEMO_CLOCK', 'Simulated clock offset in hours for E7 SLA escalation testing.', ?, ?)
       ON CONFLICT (setting_key) DO UPDATE SET
         setting_value = EXCLUDED.setting_value,
         updated_by = EXCLUDED.updated_by,
         updated_at = EXCLUDED.updated_at`
    )
    .run(CLOCK_SETTING_KEY, String(nextOffset), session.actorName, nowIso);

  invalidateAllOperationalCaches();
  return { ok: true as const, clock: await getSimulatedClockState(db) };
}

export async function resetSimulatedClock(session: SessionContext) {
  if (session.role === "CITIZEN" || !session.isAuthenticated) {
    return { ok: false as const, error: "Forbidden: staff or Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const nowIso = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO system_settings (setting_key, setting_value, category, description, updated_by, updated_at)
       VALUES (?, '0', 'DEMO_CLOCK', 'Simulated clock offset in hours for E7 SLA escalation testing.', ?, ?)
       ON CONFLICT (setting_key) DO UPDATE SET
         setting_value = '0',
         updated_by = EXCLUDED.updated_by,
         updated_at = EXCLUDED.updated_at`
    )
    .run(CLOCK_SETTING_KEY, session.actorName, nowIso);

  invalidateAllOperationalCaches();
  return { ok: true as const, clock: await getSimulatedClockState(db) };
}

function computeBaselineDeadlineIso(submissionDate: string, slaDays: number): string {
  const baseMs = Date.parse(submissionDate.includes("T") ? submissionDate : `${submissionDate}T00:00:00.000Z`);
  const validBase = Number.isNaN(baseMs) ? Date.now() : baseMs;
  return new Date(validBase + Math.max(1, Number(slaDays || 3)) * 86400_000).toISOString();
}

function computeOriginalAgeDays(submissionDate: string, effectiveNowIso: string): number {
  const subMs = Date.parse(submissionDate.includes("T") ? submissionDate : `${submissionDate}T00:00:00.000Z`);
  const effMs = Date.parse(effectiveNowIso);
  if (Number.isNaN(subMs) || Number.isNaN(effMs)) return 0;
  return Math.max(0, Math.round(((effMs - subMs) / 86400_000) * 10) / 10);
}

async function resolveOwnerForLevel(
  dbClient: DbClient,
  level: number,
  departmentId: string,
  categoryId: string
): Promise<{ userId: string; fullName: string; role: string }> {
  if (level <= 1) {
    const duty = await dbClient
      .prepare(
        `SELECT u.user_id, u.full_name, u.role
         FROM staff_assignments sa
         JOIN users u ON u.user_id = sa.user_id
         WHERE sa.department_id = ? AND u.role = 'DEPT_OFFICER' AND u.is_active = 1
         ORDER BY u.user_id ASC LIMIT 1`
      )
      .get<{ user_id: string; full_name: string; role: string }>(departmentId);
    if (duty) return { userId: duty.user_id, fullName: duty.full_name, role: duty.role };
  }

  if (level === 2) {
    const sup = await dbClient
      .prepare(
        `SELECT u.user_id, u.full_name, u.role
         FROM staff_assignments sa
         JOIN users u ON u.user_id = sa.user_id
         WHERE sa.category_id = ? AND u.role = 'CATEGORY_OFFICER' AND u.is_active = 1
         ORDER BY u.user_id ASC LIMIT 1`
      )
      .get<{ user_id: string; full_name: string; role: string }>(categoryId);
    if (sup) return { userId: sup.user_id, fullName: sup.full_name, role: sup.role };
  }

  // Level 3 Senior Officer: prefer D020 Coordination Officer, fallback ADMIN
  const coord = await dbClient
    .prepare(
      `SELECT u.user_id, u.full_name, u.role
       FROM staff_assignments sa
       JOIN users u ON u.user_id = sa.user_id
       WHERE sa.department_id = 'D020' AND u.role = 'DEPT_OFFICER' AND u.is_active = 1
       ORDER BY u.user_id ASC LIMIT 1`
    )
    .get<{ user_id: string; full_name: string; role: string }>();
  if (coord && level >= 3) {
    return { userId: coord.user_id, fullName: coord.full_name, role: coord.role };
  }

  const admin = await dbClient
    .prepare("SELECT user_id, full_name, role FROM users WHERE role = 'ADMIN' AND is_active = 1 ORDER BY user_id ASC LIMIT 1")
    .get<{ user_id: string; full_name: string; role: string }>();
  return {
    userId: admin?.user_id ?? "USR-ADMIN-01",
    fullName: admin?.full_name ?? "System Administrator",
    role: admin?.role ?? "ADMIN",
  };
}

async function notifyNewEscalationOwner(
  dbClient: DbClient,
  params: {
    grievanceId: string;
    toOwner: { userId: string; fullName: string; role: string };
    toLevel: number;
    nextDeadlineAt: string | null;
    reason: string;
    humanIntervention: boolean;
    nowIso: string;
  }
) {
  const subject = params.humanIntervention
    ? `URGENT Human Intervention Required — ${params.grievanceId}`
    : `Escalated to ${LEVEL_LABELS[params.toLevel] ?? `Level ${params.toLevel}`} — ${params.grievanceId}`;
  const body = [
    `Grievance ${params.grievanceId} has been escalated to you (${params.toOwner.fullName}).`,
    `Reason: ${params.reason}`,
    params.nextDeadlineAt ? `New Deadline: ${params.nextDeadlineAt.slice(0, 16).replace("T", " ")} UTC` : "Requires immediate senior human intervention.",
  ].join("\n");

  await dbClient
    .prepare(
      `INSERT INTO official_communications (
         comm_id, comm_type, subject, body,
         sender_user_id, sender_role, sender_name,
         recipient_user_id, recipient_role, department_id,
         is_read, is_archived, parent_comm_id, is_e2ee, created_at
       ) VALUES (?, 'DIRECT', ?, ?, 'SYSTEM', 'WORKFLOW_ENGINE', 'SamadhanSetu SLA Escalation Engine', ?, ?, NULL, 0, 0, NULL, 0, ?)`
    )
    .run(
      `COM-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      subject,
      body,
      params.toOwner.userId,
      params.toOwner.role,
      params.nowIso
    )
    .catch(() => {});
}

async function executeEscalationStep(
  tx: DbClient,
  params: {
    grievance: Record<string, unknown>;
    triggerKey: string;
    triggerType: "DISPUTE" | "REOPEN" | "SLA_MISSED";
    fromLevel: number;
    toLevel: number;
    previousDeadlineAt: string | null;
    nextDeadlineAt: string | null;
    effectiveNowIso: string;
    reason: string;
    flaggedHumanIntervention: boolean;
  }
): Promise<{ applied: boolean; toOwner?: { userId: string; fullName: string; role: string } }> {
  const grievanceId = String(params.grievance.grievance_id);
  const subDate = String(params.grievance.submission_date);
  const originalAgeDays = computeOriginalAgeDays(subDate, params.effectiveNowIso);

  const fromOwnerId = params.grievance.escalation_owner_user_id
    ? String(params.grievance.escalation_owner_user_id)
    : params.grievance.assigned_to_user_id
      ? String(params.grievance.assigned_to_user_id)
      : null;

  let fromOwnerName: string | null = null;
  if (fromOwnerId) {
    const uRow = await tx
      .prepare("SELECT full_name FROM users WHERE user_id = ?")
      .get<{ full_name: string }>(fromOwnerId);
    fromOwnerName = uRow?.full_name ?? null;
  }

  const toOwner = params.flaggedHumanIntervention
    ? await tx
        .prepare("SELECT user_id, full_name, role FROM users WHERE role = 'ADMIN' AND is_active = 1 ORDER BY user_id ASC LIMIT 1")
        .get<{ user_id: string; full_name: string; role: string }>()
        .then((u) => ({
          userId: u?.user_id ?? "USR-ADMIN-01",
          fullName: u?.full_name ?? "System Administrator",
          role: u?.role ?? "ADMIN",
        }))
    : await resolveOwnerForLevel(
        tx,
        params.toLevel,
        String(params.grievance.department_id),
        String(params.grievance.category_id)
      );

  const escId = `ESC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const ins = await tx
    .prepare(
      `INSERT INTO grievance_escalations (
         escalation_id, grievance_id, trigger_key, trigger_type,
         from_level, to_level, from_owner_user_id, to_owner_user_id,
         from_owner_name, to_owner_name, previous_deadline_at, next_deadline_at,
         original_submission_date, original_age_days, reason, flagged_human_intervention, triggered_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (trigger_key) DO NOTHING`
    )
    .run(
      escId,
      grievanceId,
      params.triggerKey,
      params.triggerType,
      params.fromLevel,
      params.toLevel,
      fromOwnerId,
      toOwner.userId,
      fromOwnerName,
      toOwner.fullName,
      params.previousDeadlineAt,
      params.nextDeadlineAt,
      subDate,
      originalAgeDays,
      params.reason,
      params.flaggedHumanIntervention ? 1 : 0,
      params.effectiveNowIso
    );

  if (Number(ins.changes ?? 0) === 0) {
    return { applied: false };
  }

  await tx
    .prepare(
      `UPDATE grievances
       SET escalation_level = ?,
           escalation_owner_user_id = ?,
           assigned_to_user_id = ?,
           current_deadline_at = ?,
           human_intervention_required = CASE WHEN ? = 1 THEN 1 ELSE human_intervention_required END,
           human_intervention_reason = CASE WHEN ? = 1 THEN ? ELSE human_intervention_reason END,
           updated_at = ?
       WHERE grievance_id = ?`
    )
    .run(
      params.toLevel,
      toOwner.userId,
      toOwner.userId,
      params.nextDeadlineAt,
      params.flaggedHumanIntervention ? 1 : 0,
      params.flaggedHumanIntervention ? 1 : 0,
      params.flaggedHumanIntervention ? params.reason : null,
      params.effectiveNowIso,
      grievanceId
    );

  await tx
    .prepare(
      `INSERT INTO audit_events (
         event_id, grievance_id, actor_type, actor_role, actor_name,
         action, explanation, evidence_json, policy_rationale, created_at
       ) VALUES (?, ?, 'SYSTEM', 'SLA_ENGINE', 'Escalation & Deadline Engine', ?, ?, ?, ?, ?)`
    )
    .run(
      `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      grievanceId,
      params.flaggedHumanIntervention ? "HUMAN_INTERVENTION_FLAGGED" : "ESCALATED_NEXT_LEVEL",
      params.flaggedHumanIntervention
        ? `Senior Officer missed deadline — flagged ${grievanceId} for Human Intervention (${toOwner.fullName}).`
        : `Escalated ${grievanceId} from Level ${params.fromLevel} to Level ${params.toLevel} (${toOwner.fullName}). Next deadline: ${params.nextDeadlineAt?.slice(0, 10) ?? "Immediate"}.`,
      JSON.stringify([
        `Trigger: ${params.triggerType}`,
        `Original Age: ${originalAgeDays}d`,
        `Previous Deadline: ${params.previousDeadlineAt ?? "Initial SLA"}`,
        `Next Deadline: ${params.nextDeadlineAt ?? "Flagged"}`,
      ]),
      "E7 escalation ladder: preserved original submission age, evidence, and deadlines under same ID.",
      params.effectiveNowIso
    );

  await notifyNewEscalationOwner(tx, {
    grievanceId,
    toOwner,
    toLevel: params.toLevel,
    nextDeadlineAt: params.nextDeadlineAt,
    reason: params.reason,
    humanIntervention: params.flaggedHumanIntervention,
    nowIso: params.effectiveNowIso,
  });

  return { applied: true, toOwner };
}

/**
 * Triggered immediately when a citizen disputes or reopens a Resolved/Closed case.
 * Reopens under the same grievance ID, escalates one level up, preserves original age & evidence, and sets next deadline.
 */
export async function handleDisputeOrReopenEscalation(
  dbClient: DbClient,
  input: {
    grievanceId: string;
    action: "CITIZEN_DISPUTE" | "CITIZEN_REOPEN";
    reason: string;
    reopenCount: number;
  }
) {
  const clock = await getSimulatedClockState(dbClient);
  const grv = await dbClient
    .prepare("SELECT * FROM grievances WHERE grievance_id = ?")
    .get<Record<string, unknown>>(input.grievanceId);
  if (!grv) return { applied: false };

  const fromLevel = Math.max(1, Number(grv.escalation_level ?? 1));
  const toLevel = Math.min(3, fromLevel + 1);
  const flaggedHuman = fromLevel >= 3;
  const previousDeadline = grv.current_deadline_at
    ? String(grv.current_deadline_at)
    : computeBaselineDeadlineIso(String(grv.submission_date), Number(grv.sla_days ?? 3));
  // Supervisor/Senior receives a fresh 48h window from effective clock
  const nextDeadline = flaggedHuman
    ? previousDeadline
    : new Date(Date.parse(clock.effectiveNowIso) + 2 * 86400_000).toISOString();

  const triggerType = input.action === "CITIZEN_DISPUTE" ? "DISPUTE" : "REOPEN";
  const triggerKey = `${input.grievanceId}:${triggerType}:${input.reopenCount}`;

  return dbClient.transaction((tx) =>
    executeEscalationStep(tx, {
      grievance: grv,
      triggerKey,
      triggerType,
      fromLevel,
      toLevel,
      previousDeadlineAt: previousDeadline,
      nextDeadlineAt: nextDeadline,
      effectiveNowIso: clock.effectiveNowIso,
      reason: `Citizen ${triggerType === "DISPUTE" ? "disputed resolution" : "reopened case"}: ${input.reason}`,
      flaggedHumanIntervention: flaggedHuman,
    })
  );
}

/**
 * Evaluates missed deadlines using the effective (or simulated) clock.
 * Guaranteed idempotent per trigger_key so each missed deadline triggers at most once.
 */
export async function evaluateMissedDeadlines(options?: { grievanceId?: string }) {
  const db = await getDb();
  const clock = await getSimulatedClockState(db);
  const effIso = clock.effectiveNowIso;

  const rows = options?.grievanceId
    ? await db
        .prepare(
          `SELECT * FROM grievances
           WHERE grievance_id = ? AND status NOT IN ('Resolved', 'Closed') AND is_quarantined = 0`
        )
        .all<Record<string, unknown>>(options.grievanceId)
    : await db
        .prepare(
          `SELECT * FROM grievances
           WHERE status NOT IN ('Resolved', 'Closed')
             AND is_quarantined = 0
             AND human_intervention_required = 0
           ORDER BY submission_date ASC
           LIMIT 30`
        )
        .all<Record<string, unknown>>();

  let escalatedCount = 0;
  let humanFlaggedCount = 0;
  const actions: Array<{ grievanceId: string; fromLevel: number; toLevel: number; humanIntervention: boolean }> = [];

  for (const grv of rows) {
    if (Boolean(grv.human_intervention_required)) continue;
    const gid = String(grv.grievance_id);
    const currentLevel = Math.max(1, Number(grv.escalation_level ?? 1));
    const currentDeadline = grv.current_deadline_at
      ? String(grv.current_deadline_at)
      : computeBaselineDeadlineIso(String(grv.submission_date), Number(grv.sla_days ?? 3));

    if (Date.parse(effIso) <= Date.parse(currentDeadline)) {
      continue; // Not missed yet
    }

    if (currentLevel >= 3) {
      const triggerKey = `${gid}:SLA_MISS:L3_INTERVENTION:${currentDeadline}`;
      const res = await db.transaction((tx) =>
        executeEscalationStep(tx, {
          grievance: grv,
          triggerKey,
          triggerType: "SLA_MISSED",
          fromLevel: 3,
          toLevel: 3,
          previousDeadlineAt: currentDeadline,
          nextDeadlineAt: null,
          effectiveNowIso: effIso,
          reason: `Senior Officer deadline (${currentDeadline.slice(0, 10)}) missed — flagged for immediate Human Intervention.`,
          flaggedHumanIntervention: true,
        })
      );
      if (res.applied) {
        humanFlaggedCount += 1;
        actions.push({ grievanceId: gid, fromLevel: 3, toLevel: 3, humanIntervention: true });
      }
      continue;
    }

    const nextLevel = currentLevel + 1;
    const nextDeadline = new Date(Date.parse(effIso) + 2 * 86400_000).toISOString();
    const triggerKey = `${gid}:SLA_MISS:L${currentLevel}_TO_L${nextLevel}:${currentDeadline}`;
    const res = await db.transaction((tx) =>
      executeEscalationStep(tx, {
        grievance: grv,
        triggerKey,
        triggerType: "SLA_MISSED",
        fromLevel: currentLevel,
        toLevel: nextLevel,
        previousDeadlineAt: currentDeadline,
        nextDeadlineAt: nextDeadline,
        effectiveNowIso: effIso,
        reason: `${LEVEL_LABELS[currentLevel] ?? `Level ${currentLevel}`} missed SLA deadline (${currentDeadline.slice(0, 10)}) — escalated to ${LEVEL_LABELS[nextLevel]}.`,
        flaggedHumanIntervention: false,
      })
    );
    if (res.applied) {
      escalatedCount += 1;
      actions.push({ grievanceId: gid, fromLevel: currentLevel, toLevel: nextLevel, humanIntervention: false });
    }
  }

  if (escalatedCount > 0 || humanFlaggedCount > 0) {
    invalidateAllOperationalCaches();
  }

  return {
    ok: true as const,
    clock,
    evaluated: rows.length,
    escalatedCount,
    humanFlaggedCount,
    actions,
  };
}

export async function getGrievanceEscalationOverview(session: SessionContext, grievanceId: string) {
  if (!session.isAuthenticated || !session.userId) {
    return { ok: false as const, error: "Authentication required.", httpStatus: 401 as const };
  }
  const db = await getDb();
  const grv = await db
    .prepare("SELECT * FROM grievances WHERE grievance_id = ?")
    .get<Record<string, unknown>>(grievanceId);
  if (!grv) {
    return { ok: false as const, error: "Grievance not found.", httpStatus: 404 as const };
  }

  let allowed = canAccessGrievance(session, {
    department_id: String(grv.department_id),
    category_id: String(grv.category_id),
    subcategory: grv.subcategory ? String(grv.subcategory) : undefined,
    routing_mode: grv.routing_mode ? String(grv.routing_mode) : undefined,
    ai_confidence: grv.ai_confidence !== undefined ? Number(grv.ai_confidence) : undefined,
    sensitive: Boolean(grv.sensitive),
    citizen_user_id: grv.citizen_user_id ? String(grv.citizen_user_id) : null,
    assigned_to_user_id: grv.assigned_to_user_id ? String(grv.assigned_to_user_id) : null,
    escalation_owner_user_id: grv.escalation_owner_user_id ? String(grv.escalation_owner_user_id) : null,
  });

  if (!allowed && session.role === "DEPT_OFFICER") {
    const depts = getEffectiveDeptScope(session);
    if (depts.length > 0) {
      const m = await db
        .prepare(
          `SELECT 1 FROM grievance_tasks WHERE grievance_id = ? AND department_id IN (${depts.map(() => "?").join(",")}) LIMIT 1`
        )
        .get(grievanceId, ...depts);
      allowed = Boolean(m);
    }
  }
  if (!allowed) {
    return { ok: false as const, error: "Forbidden.", httpStatus: 403 as const };
  }

  const [clock, escRows, attCountRow] = await Promise.all([
    getSimulatedClockState(db),
    db
      .prepare("SELECT * FROM grievance_escalations WHERE grievance_id = ? ORDER BY triggered_at ASC")
      .all<Record<string, unknown>>(grievanceId),
    db
      .prepare("SELECT COUNT(*) as cnt FROM attachments WHERE grievance_id = ?")
      .get<{ cnt: number }>(grievanceId),
  ]);

  const ownerId = grv.escalation_owner_user_id
    ? String(grv.escalation_owner_user_id)
    : grv.assigned_to_user_id
      ? String(grv.assigned_to_user_id)
      : null;
  let ownerName: string | null = null;
  if (ownerId) {
    const u = await db.prepare("SELECT full_name FROM users WHERE user_id = ?").get<{ full_name: string }>(ownerId);
    ownerName = u?.full_name ?? null;
  }

  const level = Math.max(1, Number(grv.escalation_level ?? 1));
  const subDate = String(grv.submission_date);
  const baselineDeadline = computeBaselineDeadlineIso(subDate, Number(grv.sla_days ?? 3));
  const currentDeadline = grv.current_deadline_at ? String(grv.current_deadline_at) : baselineDeadline;
  const isOpen = !["Resolved", "Closed"].includes(String(grv.status));
  const isDeadlineMissed =
    isOpen && Date.parse(clock.effectiveNowIso) > Date.parse(currentDeadline);

  const escalations: GrievanceEscalationRecord[] = escRows.map((r) => ({
    escalation_id: String(r.escalation_id),
    grievance_id: String(r.grievance_id),
    trigger_key: String(r.trigger_key),
    trigger_type: String(r.trigger_type) as GrievanceEscalationRecord["trigger_type"],
    from_level: Number(r.from_level),
    to_level: Number(r.to_level),
    from_owner_user_id: r.from_owner_user_id ? String(r.from_owner_user_id) : null,
    to_owner_user_id: r.to_owner_user_id ? String(r.to_owner_user_id) : null,
    from_owner_name: r.from_owner_name ? String(r.from_owner_name) : null,
    to_owner_name: r.to_owner_name ? String(r.to_owner_name) : null,
    previous_deadline_at: r.previous_deadline_at ? String(r.previous_deadline_at) : null,
    next_deadline_at: r.next_deadline_at ? String(r.next_deadline_at) : null,
    original_submission_date: String(r.original_submission_date),
    original_age_days: Number(r.original_age_days ?? 0),
    reason: String(r.reason),
    flagged_human_intervention: Boolean(r.flagged_human_intervention),
    triggered_at: String(r.triggered_at),
  }));

  return {
    ok: true as const,
    grievanceId,
    clock,
    current: {
      status: String(grv.status),
      level,
      levelLabel: LEVEL_LABELS[level] ?? `Level ${level}`,
      ownerUserId: ownerId,
      ownerName,
      currentDeadlineAt: currentDeadline,
      baselineDeadlineAt: baselineDeadline,
      originalSubmissionDate: subDate,
      originalAgeDays: computeOriginalAgeDays(subDate, clock.effectiveNowIso),
      evidenceCount: Number(attCountRow?.cnt ?? 0),
      reopenCount: Number(grv.reopen_count ?? 0),
      humanInterventionRequired: Boolean(grv.human_intervention_required),
      humanInterventionReason: grv.human_intervention_reason ? String(grv.human_intervention_reason) : null,
      isDeadlineMissed,
    },
    escalations,
  };
}
