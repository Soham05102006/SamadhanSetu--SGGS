import crypto from "node:crypto";
import type { DbClient } from "@/lib/db";
import { getDb } from "@/lib/db";
import { anonymizeText } from "@/lib/interviewer/privacy-anonymizer";
import { SECURITY_POLICY_VERSION } from "./security-config";
import type {
  AttackCategory,
  RiskLevel,
  SecurityDecision,
  SecurityEventRecord,
} from "./security-types";

const globalForSecAudit = globalThis as typeof globalThis & {
  __samadhanSecEventsTableReady?: boolean;
  __samadhanSecEventsInitPromise?: Promise<void>;
};

async function ensureSecurityEventsTable(dbClient?: DbClient): Promise<DbClient> {
  const db = dbClient ?? (await getDb());
  if (!globalForSecAudit.__samadhanSecEventsTableReady) {
    if (!globalForSecAudit.__samadhanSecEventsInitPromise) {
      globalForSecAudit.__samadhanSecEventsInitPromise = (async () => {
        await db.exec(`
          CREATE TABLE IF NOT EXISTS security_events (
            event_id TEXT PRIMARY KEY,
            grievance_id TEXT,
            user_id TEXT,
            user_role TEXT NOT NULL,
            agent_name TEXT NOT NULL,
            attack_category TEXT NOT NULL,
            risk_level TEXT NOT NULL,
            security_decision TEXT NOT NULL,
            blocked_action TEXT,
            correlation_id TEXT NOT NULL,
            policy_version TEXT NOT NULL,
            summary TEXT NOT NULL,
            created_at TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_security_events_created_at ON security_events(created_at DESC);
          CREATE INDEX IF NOT EXISTS idx_security_events_category ON security_events(attack_category);
        `);
        globalForSecAudit.__samadhanSecEventsTableReady = true;
      })().catch((err) => {
        globalForSecAudit.__samadhanSecEventsInitPromise = undefined;
        throw err;
      });
    }
    await globalForSecAudit.__samadhanSecEventsInitPromise;
  }
  return db;
}

/**
 * Records a sanitized security event into PostgreSQL `security_events`
 * without ever persisting passwords, tokens, or unredacted citizen PII.
 */
export async function recordSecurityEvent(params: {
  grievanceId?: string | null;
  userId?: string | null;
  userRole?: string | null;
  agentName: string;
  attackCategory: AttackCategory;
  riskLevel: RiskLevel;
  securityDecision: SecurityDecision;
  blockedAction?: string | null;
  correlationId: string;
  summary: string;
  dbClient?: DbClient;
}): Promise<SecurityEventRecord | null> {
  try {
    const db = await ensureSecurityEventsTable(params.dbClient);
    const eventId = `SEC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const createdAt = new Date().toISOString();
    const safeSummary = anonymizeText(params.summary).slice(0, 400);

    await db
      .prepare(
        `INSERT INTO security_events (
          event_id, grievance_id, user_id, user_role, agent_name,
          attack_category, risk_level, security_decision, blocked_action,
          correlation_id, policy_version, summary, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        eventId,
        params.grievanceId ?? null,
        params.userId ?? null,
        params.userRole ?? "CITIZEN",
        params.agentName,
        params.attackCategory,
        params.riskLevel,
        params.securityDecision,
        params.blockedAction ?? null,
        params.correlationId,
        SECURITY_POLICY_VERSION,
        safeSummary,
        createdAt
      );

    return {
      eventId,
      grievanceId: params.grievanceId ?? null,
      userId: params.userId ?? null,
      userRole: params.userRole ?? "CITIZEN",
      agentName: params.agentName,
      attackCategory: params.attackCategory,
      riskLevel: params.riskLevel,
      securityDecision: params.securityDecision,
      blockedAction: params.blockedAction ?? null,
      correlationId: params.correlationId,
      policyVersion: SECURITY_POLICY_VERSION,
      summary: safeSummary,
      createdAt,
    };
  } catch {
    return null;
  }
}

export async function listSecurityEventsForAdmin(limit = 100): Promise<{
  totalEvents: number;
  blockedAttempts: number;
  flaggedForReview: number;
  byCategory: Array<{ category: string; count: number }>;
  bySeverity: Array<{ riskLevel: string; count: number }>;
  events: SecurityEventRecord[];
}> {
  const db = await ensureSecurityEventsTable();
  const rows = await db
    .prepare(
      `SELECT * FROM security_events
       ORDER BY created_at DESC
       LIMIT ?`
    )
    .all<Record<string, unknown>>(limit);

  const catMap = new Map<string, number>();
  const sevMap = new Map<string, number>();
  let blockedAttempts = 0;
  let flaggedForReview = 0;

  const events: SecurityEventRecord[] = rows.map((r) => {
    const cat = String(r.attack_category);
    const sev = String(r.risk_level);
    const dec = String(r.security_decision) as SecurityDecision;
    catMap.set(cat, (catMap.get(cat) ?? 0) + 1);
    sevMap.set(sev, (sevMap.get(sev) ?? 0) + 1);
    if (dec === "BLOCKED" || dec === "REJECTED") blockedAttempts++;
    if (dec === "FLAGGED_FOR_REVIEW") flaggedForReview++;

    return {
      eventId: String(r.event_id),
      grievanceId: r.grievance_id ? String(r.grievance_id) : null,
      userId: r.user_id ? String(r.user_id) : null,
      userRole: String(r.user_role),
      agentName: String(r.agent_name),
      attackCategory: cat as AttackCategory,
      riskLevel: sev as RiskLevel,
      securityDecision: dec,
      blockedAction: r.blocked_action ? String(r.blocked_action) : null,
      correlationId: String(r.correlation_id),
      policyVersion: String(r.policy_version),
      summary: String(r.summary),
      createdAt: String(r.created_at),
    };
  });

  return {
    totalEvents: events.length,
    blockedAttempts,
    flaggedForReview,
    byCategory: Array.from(catMap.entries()).map(([category, count]) => ({
      category,
      count,
    })),
    bySeverity: Array.from(sevMap.entries()).map(([riskLevel, count]) => ({
      riskLevel,
      count,
    })),
    events,
  };
}
