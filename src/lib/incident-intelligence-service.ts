import crypto from "node:crypto";
import { canAccessGrievance, isStaffRole } from "@/lib/auth";
import { getDb } from "@/lib/db";
import type { SessionContext } from "@/lib/types";

let incidentV2TablesReady = false;
export async function ensureIncidentV2Tables() {
  if (incidentV2TablesReady) return;
  const db = await getDb();
  await db.exec(`
    CREATE TABLE IF NOT EXISTS incident_similarity_scores (
      score_id TEXT PRIMARY KEY,
      grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
      candidate_grievance_id TEXT REFERENCES grievances(grievance_id) ON DELETE SET NULL,
      incident_id TEXT REFERENCES incidents(incident_id) ON DELETE SET NULL,
      text_score DOUBLE PRECISION NOT NULL DEFAULT 0,
      location_score DOUBLE PRECISION NOT NULL DEFAULT 0,
      department_score DOUBLE PRECISION NOT NULL DEFAULT 0,
      time_score DOUBLE PRECISION NOT NULL DEFAULT 0,
      image_score DOUBLE PRECISION NOT NULL DEFAULT 0,
      identifier_score DOUBLE PRECISION NOT NULL DEFAULT 0,
      total_score DOUBLE PRECISION NOT NULL DEFAULT 0,
      decision TEXT NOT NULL,
      matched_identifiers_json TEXT NOT NULL DEFAULT '[]',
      explanation TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS incident_audit_logs (
      audit_id TEXT PRIMARY KEY,
      incident_id TEXT,
      grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
      action TEXT NOT NULL,
      actor_user_id TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      previous_incident_id TEXT,
      new_incident_id TEXT,
      reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS incident_similarity_config (
      config_id TEXT PRIMARY KEY,
      strong_match_threshold DOUBLE PRECISION NOT NULL DEFAULT 90,
      possible_match_threshold DOUBLE PRECISION NOT NULL DEFAULT 75,
      max_geo_distance_km DOUBLE PRECISION NOT NULL DEFAULT 1.5,
      window_days INTEGER NOT NULL DEFAULT 14,
      updated_by TEXT,
      updated_at TEXT NOT NULL
    );
  `);
  incidentV2TablesReady = true;
}

export async function getIncidentIntelligenceDetail(
  session: SessionContext,
  incidentId: string
) {
  await ensureIncidentV2Tables();
  if (!session.isAuthenticated || !isStaffRole(session.role)) {
    return { ok: false as const, httpStatus: 403 as const, error: "Staff role required." };
  }

  const db = await getDb();
  const inc = await db
    .prepare(
      `SELECT i.*, d.department_name
       FROM incidents i
       LEFT JOIN departments d ON d.department_id = i.department_id
       WHERE i.incident_id = ?`
    )
    .get<Record<string, unknown>>(incidentId);

  if (!inc) {
    return { ok: false as const, httpStatus: 404 as const, error: "Incident not found." };
  }

  const memberRows = await db
    .prepare(
      `SELECT g.*, d.department_name
       FROM grievances g
       LEFT JOIN departments d ON d.department_id = g.department_id
       WHERE g.incident_id = ? AND g.is_quarantined = 0
       ORDER BY g.submission_date ASC`
    )
    .all<Record<string, unknown>>(incidentId);

  const accessibleMembers = memberRows.filter((m) =>
    canAccessGrievance(session, {
      department_id: String(m.department_id ?? ""),
      category_id: String(m.category_id ?? ""),
      sensitive: Boolean(m.sensitive),
      citizen_user_id: m.citizen_user_id ? String(m.citizen_user_id) : null,
    })
  );

  if (memberRows.length > 0 && accessibleMembers.length === 0) {
    return { ok: false as const, httpStatus: 403 as const, error: "Forbidden: outside your scope." };
  }

  const distinctCitizens = new Set(
    accessibleMembers.map((m) => String(m.citizen_user_id || m.citizen_contact || m.grievance_id))
  ).size;

  const firstReportedAt = accessibleMembers[0]?.submission_date
    ? String(accessibleMembers[0].submission_date)
    : String(inc.created_at);
  const latestReportedAt = accessibleMembers[accessibleMembers.length - 1]?.submission_date
    ? String(accessibleMembers[accessibleMembers.length - 1].submission_date)
    : String(inc.updated_at);

  // Fetch related work_photos across linked grievances (privacy-safe proxy URLs)
  const memberIds = accessibleMembers.map((m) => String(m.grievance_id));
  const photos: Array<{
    photo_id: string;
    grievance_id: string;
    category: string;
    original_name: string;
    url: string;
    uploaded_at: string;
  }> = [];

  if (memberIds.length > 0) {
    const placeholders = memberIds.map(() => "?").join(", ");
    const photoRows = await db
      .prepare(
        `SELECT photo_id, grievance_id, category, original_name, uploaded_at
         FROM work_photos
         WHERE grievance_id IN (${placeholders})
         ORDER BY uploaded_at DESC
         LIMIT 24`
      )
      .all<Record<string, unknown>>(...memberIds)
      .catch(() => []);

    for (const pr of photoRows) {
      const gid = String(pr.grievance_id);
      const pid = String(pr.photo_id);
      photos.push({
        photo_id: pid,
        grievance_id: gid,
        category: String(pr.category),
        original_name: String(pr.original_name),
        url: `/api/grievances/${encodeURIComponent(gid)}/work-photos/${encodeURIComponent(pid)}/image`,
        uploaded_at: String(pr.uploaded_at),
      });
    }
  }

  const mapPoints = accessibleMembers
    .filter(
      (m) =>
        typeof m.latitude === "number" &&
        typeof m.longitude === "number" &&
        !Boolean(m.sensitive) &&
        !Boolean(m.identity_hiding)
    )
    .map((m) => ({
      grievance_id: String(m.grievance_id),
      latitude: Number(m.latitude),
      longitude: Number(m.longitude),
      locality: String(m.broad_location_locality ?? ""),
      status: String(m.status ?? ""),
      priority: String(m.priority ?? "MEDIUM"),
      submission_date: String(m.submission_date ?? ""),
    }));

  const historyRows = await db
    .prepare(
      `SELECT * FROM incident_audit_logs
       WHERE incident_id = ? OR previous_incident_id = ? OR new_incident_id = ?
       ORDER BY created_at DESC
       LIMIT 50`
    )
    .all<Record<string, unknown>>(incidentId, incidentId, incidentId);

  return {
    ok: true as const,
    incident: {
      incident_id: String(inc.incident_id),
      title: String(inc.title),
      category_id: String(inc.category_id),
      department_id: String(inc.department_id),
      department_name: String(inc.department_name ?? inc.department_id),
      taluka: String(inc.taluka),
      locality: String(inc.locality),
      status: String(inc.status),
      priority: String(inc.priority),
      complaint_count: Number(inc.complaint_count ?? accessibleMembers.length),
      distinctCitizenCount: distinctCitizens,
      firstReportedAt,
      latestReportedAt,
      primaryComplaint: accessibleMembers[0]
        ? {
            grievance_id: String(accessibleMembers[0].grievance_id),
            complaint_text: String(accessibleMembers[0].complaint_text),
            submission_date: String(accessibleMembers[0].submission_date),
          }
        : null,
    },
    members: accessibleMembers.map((m) => ({
      grievance_id: String(m.grievance_id),
      complaint_text: String(m.complaint_text),
      language: String(m.language),
      status: String(m.status),
      priority: String(m.priority),
      submission_date: String(m.submission_date),
      locality:
        Boolean(m.sensitive) || Boolean(m.identity_hiding)
          ? "Protected Locality"
          : String(m.broad_location_locality ?? ""),
      taluka: String(m.broad_location_taluka ?? ""),
      citizen_name:
        Boolean(m.sensitive) || Boolean(m.identity_hiding)
          ? "Protected Citizen"
          : String(m.citizen_name ?? "Citizen"),
      sensitive: Boolean(m.sensitive),
      identity_hiding: Boolean(m.identity_hiding),
    })),
    photos,
    mapPoints,
    history: historyRows,
  };
}

export async function manualIncidentGroupingAction(
  session: SessionContext,
  input: {
    action: "LINK_TO_INCIDENT" | "SEPARATE_FROM_INCIDENT";
    grievanceId: string;
    incidentId?: string;
    reason?: string;
  }
) {
  await ensureIncidentV2Tables();
  if (!session.isAuthenticated || !isStaffRole(session.role)) {
    return { ok: false as const, httpStatus: 403 as const, error: "Staff role required." };
  }
  if (session.isSupervisory && session.readOnly) {
    return { ok: false as const, httpStatus: 403 as const, error: "Read-only supervisory mode." };
  }

  const db = await getDb();
  const grv = await db
    .prepare(
      `SELECT grievance_id, department_id, category_id, sensitive, citizen_user_id, incident_id
       FROM grievances WHERE grievance_id = ?`
    )
    .get<Record<string, unknown>>(input.grievanceId);

  if (!grv) {
    return { ok: false as const, httpStatus: 404 as const, error: "Grievance not found." };
  }

  if (
    !canAccessGrievance(session, {
      department_id: String(grv.department_id ?? ""),
      category_id: String(grv.category_id ?? ""),
      sensitive: Boolean(grv.sensitive),
      citizen_user_id: grv.citizen_user_id ? String(grv.citizen_user_id) : null,
    })
  ) {
    return { ok: false as const, httpStatus: 403 as const, error: "Forbidden: outside your scope." };
  }

  const prevIncidentId = grv.incident_id ? String(grv.incident_id) : null;
  const nowIso = new Date().toISOString();
  const reason = (input.reason || "").trim() || `${input.action} by ${session.actorName}`;

  if (input.action === "LINK_TO_INCIDENT") {
    const targetIncId = (input.incidentId || "").trim().toUpperCase();
    if (!targetIncId) {
      return { ok: false as const, httpStatus: 400 as const, error: "incidentId is required." };
    }
    const targetInc = await db
      .prepare("SELECT incident_id FROM incidents WHERE incident_id = ?")
      .get<{ incident_id: string }>(targetIncId);
    if (!targetInc) {
      return { ok: false as const, httpStatus: 404 as const, error: "Target incident not found." };
    }

    await db.transaction(async (tx) => {
      await tx
        .prepare(
          `UPDATE grievances
           SET incident_id = ?, incident_match_status = 'CONFIRMED_GROUP', possible_incident_id = NULL, updated_at = ?
           WHERE grievance_id = ?`
        )
        .run(targetIncId, nowIso, input.grievanceId);

      await tx
        .prepare(
          `UPDATE incidents
           SET complaint_count = (SELECT COUNT(*)::int FROM grievances WHERE incident_id = ?), updated_at = ?
           WHERE incident_id = ?`
        )
        .run(targetIncId, nowIso, targetIncId);

      if (prevIncidentId && prevIncidentId !== targetIncId) {
        await tx
          .prepare(
            `UPDATE incidents
             SET complaint_count = GREATEST(0, (SELECT COUNT(*)::int FROM grievances WHERE incident_id = ?)), updated_at = ?
             WHERE incident_id = ?`
          )
          .run(prevIncidentId, nowIso, prevIncidentId);
      }

      await tx
        .prepare(
          `INSERT INTO incident_audit_logs (
            audit_id, incident_id, grievance_id, action, actor_user_id, actor_role, actor_name,
            previous_incident_id, new_incident_id, reason, created_at
          ) VALUES (?, ?, ?, 'MANUAL_LINK_TO_INCIDENT', ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          `IAU-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          targetIncId,
          input.grievanceId,
          session.userId ?? session.role,
          session.role,
          session.actorName,
          prevIncidentId,
          targetIncId,
          reason,
          nowIso
        );

      await tx
        .prepare(
          `INSERT INTO audit_events (
            event_id, grievance_id, actor_type, actor_role, actor_name,
            model_name, confidence, action, explanation, evidence_json,
            policy_rationale, created_at
          ) VALUES (?, ?, 'STAFF', ?, ?, NULL, NULL, 'MANUAL_INCIDENT_LINK', ?, ?, ?, ?)`
        )
        .run(
          `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          input.grievanceId,
          session.role,
          session.actorName,
          `Manually linked ${input.grievanceId} to incident ${targetIncId}: ${reason}`,
          JSON.stringify([targetIncId]),
          "Officer manual incident grouping adjustment.",
          nowIso
        );
    });

    return { ok: true as const, grievanceId: input.grievanceId, incidentId: targetIncId, action: input.action };
  }

  // SEPARATE_FROM_INCIDENT
  if (!prevIncidentId) {
    return { ok: false as const, httpStatus: 400 as const, error: "Grievance is not currently linked to an incident." };
  }

  await db.transaction(async (tx) => {
    await tx
      .prepare(
        `UPDATE grievances
         SET incident_id = NULL, incident_match_status = 'NONE', possible_incident_id = NULL, updated_at = ?
         WHERE grievance_id = ?`
      )
      .run(nowIso, input.grievanceId);

    await tx
      .prepare(
        `UPDATE incidents
         SET complaint_count = GREATEST(0, (SELECT COUNT(*)::int FROM grievances WHERE incident_id = ?)), updated_at = ?
         WHERE incident_id = ?`
      )
      .run(prevIncidentId, nowIso, prevIncidentId);

    await tx
      .prepare(
        `INSERT INTO incident_audit_logs (
          audit_id, incident_id, grievance_id, action, actor_user_id, actor_role, actor_name,
          previous_incident_id, new_incident_id, reason, created_at
        ) VALUES (?, ?, ?, 'MANUAL_SEPARATE_FROM_INCIDENT', ?, ?, ?, ?, NULL, ?, ?)`
      )
      .run(
        `IAU-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        prevIncidentId,
        input.grievanceId,
        session.userId ?? session.role,
        session.role,
        session.actorName,
        prevIncidentId,
        reason,
        nowIso
      );

    await tx
      .prepare(
        `INSERT INTO audit_events (
          event_id, grievance_id, actor_type, actor_role, actor_name,
          model_name, confidence, action, explanation, evidence_json,
          policy_rationale, created_at
        ) VALUES (?, ?, 'STAFF', ?, ?, NULL, NULL, 'MANUAL_INCIDENT_SEPARATE', ?, ?, ?, ?)`
      )
      .run(
        `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        input.grievanceId,
        session.role,
        session.actorName,
        `Separated ${input.grievanceId} from incident ${prevIncidentId}: ${reason}`,
        JSON.stringify([prevIncidentId]),
        "Officer manual separation of incorrectly grouped complaint.",
        nowIso
      );
  });

  return { ok: true as const, grievanceId: input.grievanceId, previousIncidentId: prevIncidentId, action: input.action };
}
