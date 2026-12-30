import { getDb, type DbClient } from "@/lib/db";
import type { SessionContext } from "@/lib/types";

export interface PolicyTimelineEvent {
  eventId: string;
  eventType: string;
  source: "SYSTEM" | "ADMIN";
  versionId: string;
  fromVersionId: string | null;
  actorId: string | null;
  actorName: string;
  summary: string;
  details: Record<string, unknown>;
  timestamp: string;
}

export interface PolicyTimelineFilter {
  versionId?: string;
  actor?: string;
  eventType?: string;
  from?: string;
  to?: string;
}

export interface PolicyTimelineResult {
  events: PolicyTimelineEvent[];
  missingHistoryNotes: string[];
  totalCount: number;
}

const SYSTEM_ACTION_PREFIXES = new Set([
  "UPLOAD_VALIDATED",
  "UPLOAD_REJECTED",
  "POLICY_VALIDATED",
  "POLICY_VALIDATION_FAILED",
  "GUARDIAN_ALERT",
  "GUARDIAN_AUTO_ROLLBACK",
]);

export async function getPolicyExplainabilityTimeline(
  session: SessionContext,
  filter?: PolicyTimelineFilter,
  dbOverride?: DbClient
): Promise<PolicyTimelineResult> {
  if (!session.isAuthenticated || session.role !== "ADMIN") {
    throw new Error("Forbidden: ADMIN role required for Policy Explainability Timeline.");
  }

  const db = dbOverride ?? (await getDb());
  const [logRows, approvalRows, versionRows] = await Promise.all([
    db
      .prepare("SELECT * FROM policy_activation_logs ORDER BY created_at DESC LIMIT 300")
      .all<Record<string, unknown>>(),
    db
      .prepare("SELECT * FROM policy_approval_requests ORDER BY created_at DESC LIMIT 100")
      .all<Record<string, unknown>>(),
    db
      .prepare("SELECT version_id, uploaded_by, created_at FROM policy_versions")
      .all<Record<string, unknown>>(),
  ]);

  const events: PolicyTimelineEvent[] = [];

  for (const r of logRows) {
    const actionType = String(r.action_type);
    let details: Record<string, unknown> = {};
    try {
      details = JSON.parse(String(r.details_json || "{}"));
    } catch {
      details = {};
    }
    events.push({
      eventId: String(r.log_id),
      eventType: actionType,
      source: SYSTEM_ACTION_PREFIXES.has(actionType) ? "SYSTEM" : "ADMIN",
      versionId: String(r.to_version_id),
      fromVersionId: r.from_version_id ? String(r.from_version_id) : null,
      actorId: r.actor_user_id ? String(r.actor_user_id) : null,
      actorName: String(r.actor_name),
      summary: String(r.summary),
      details,
      timestamp: String(r.created_at),
    });
  }

  // Note any policy versions whose upload log is missing from policy_activation_logs (never fabricate events)
  const loggedVersions = new Set(events.map((e) => e.versionId));
  const missingHistoryNotes: string[] = [];
  for (const v of versionRows) {
    const vid = String(v.version_id);
    if (!loggedVersions.has(vid)) {
      missingHistoryNotes.push(
        `Version ${vid} (created ${String(v.created_at)}) has no detailed audit log entries in policy_activation_logs.`
      );
    }
  }

  if (approvalRows.length === 0 && versionRows.length > 0) {
    missingHistoryNotes.push("No approval request records exist yet in policy_approval_requests.");
  }

  const filtered = events.filter((ev) => {
    if (filter?.versionId && ev.versionId !== filter.versionId && ev.fromVersionId !== filter.versionId) {
      return false;
    }
    if (filter?.actor) {
      const q = filter.actor.trim().toLowerCase();
      if (!ev.actorName.toLowerCase().includes(q) && !(ev.actorId ?? "").toLowerCase().includes(q)) {
        return false;
      }
    }
    if (filter?.eventType && ev.eventType !== filter.eventType) {
      return false;
    }
    if (filter?.from && ev.timestamp < filter.from) return false;
    if (filter?.to && ev.timestamp > filter.to) return false;
    return true;
  });

  filtered.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  return {
    events: filtered,
    missingHistoryNotes,
    totalCount: filtered.length,
  };
}
