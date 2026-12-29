import { getDb } from "@/lib/db";
import {
  ANNOUNCEMENT_CATEGORIES,
  type AnnouncementCategory,
  type AnnouncementPriority,
} from "@/lib/announcements";
import { createAnnouncement } from "@/lib/announcements-service";
import { getCachedSWR, invalidateCache } from "@/lib/server-cache";
import type { SessionContext } from "@/lib/types";

export type AiProgressStage =
  | "REPORTED"
  | "ACTION_INITIATED"
  | "WORK_IN_PROGRESS"
  | "PARTIALLY_RESOLVED"
  | "RESOLVED";

export type AiUpdateReviewStatus =
  | "PENDING_REVIEW"
  | "VERIFICATION_REQUESTED"
  | "DRAFT"
  | "APPROVED"
  | "REJECTED";

export interface AiComplaintSample {
  grievanceId: string;
  subcategory: string;
  description: string;
  status: string;
  priority: string;
  submissionDate: string;
  locality: string;
  resolutionText?: string | null;
}

export interface AiStatusDistribution {
  pending: number;
  inProgress: number;
  resolved: number;
  total: number;
}

export interface AiDetectedUpdateRecord {
  aiUpdateId: string;
  clusterKey: string;
  title: string;
  category: AnnouncementCategory;
  affectedLocations: string;
  departmentId: string | null;
  departmentName: string | null;
  complaintCount: number;
  complaintIds: string[];
  complaintSamples: AiComplaintSample[];
  dateRangeStart: string;
  dateRangeEnd: string;
  statusDistribution: AiStatusDistribution;
  progressStage: AiProgressStage;
  aiSummary: string;
  suggestedAnnouncement: string;
  recommendedPriority: AnnouncementPriority;
  confidenceScore: number;
  generationReason: string;
  reviewStatus: AiUpdateReviewStatus;
  rejectionReason: string | null;
  adminNotes: string | null;
  publishedAnnouncementId: string | null;
  reviewedBy: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  detectedAt: string;
  lastUpdatedAt: string;
}

interface AiDetectedUpdateRow {
  ai_update_id: string;
  cluster_key: string;
  title: string;
  category: string;
  affected_locations: string;
  department_id: string | null;
  department_name: string | null;
  complaint_count: number;
  complaint_ids_json: string;
  complaint_samples_json: string;
  date_range_start: string;
  date_range_end: string;
  status_distribution_json: string;
  progress_stage: string;
  ai_summary: string;
  suggested_announcement: string;
  recommended_priority: string;
  confidence_score: number;
  generation_reason: string;
  review_status: string;
  rejection_reason: string | null;
  admin_notes: string | null;
  published_announcement_id: string | null;
  reviewed_by: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  detected_at: string;
  last_updated_at: string;
}

export interface AiUpdateActionInput {
  aiUpdateId: string;
  action: "APPROVE_AND_PUBLISH" | "REQUEST_VERIFICATION" | "SAVE_DRAFT" | "REJECT";
  title?: string;
  description?: string;
  category?: AnnouncementCategory;
  priority?: AnnouncementPriority;
  publishedAt?: string;
  expiresAt?: string | null;
  affectedAreas?: string | null;
  additionalInfo?: string | null;
  sourceUrl?: string | null;
  adminNotes?: string;
  rejectionReason?: string;
}

const globalForAiUpdates = globalThis as typeof globalThis & {
  __samadhanAiUpdatesTableReady?: boolean;
  __samadhanAiUpdatesInitPromise?: Promise<void>;
  __samadhanAiLastTriggerMs?: number;
};

function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function rowToRecord(row: AiDetectedUpdateRow): AiDetectedUpdateRecord {
  const category = ANNOUNCEMENT_CATEGORIES.includes(row.category as AnnouncementCategory)
    ? (row.category as AnnouncementCategory)
    : "PUBLIC_ANNOUNCEMENTS";

  const priority: AnnouncementPriority =
    row.recommended_priority === "urgent"
      ? "urgent"
      : row.recommended_priority === "important"
        ? "important"
        : "normal";

  const reviewStatus: AiUpdateReviewStatus =
    row.review_status === "VERIFICATION_REQUESTED" ||
    row.review_status === "DRAFT" ||
    row.review_status === "APPROVED" ||
    row.review_status === "REJECTED"
      ? row.review_status
      : "PENDING_REVIEW";

  const progressStage: AiProgressStage =
    row.progress_stage === "ACTION_INITIATED" ||
    row.progress_stage === "WORK_IN_PROGRESS" ||
    row.progress_stage === "PARTIALLY_RESOLVED" ||
    row.progress_stage === "RESOLVED"
      ? row.progress_stage
      : "REPORTED";

  return {
    aiUpdateId: row.ai_update_id,
    clusterKey: row.cluster_key,
    title: row.title,
    category,
    affectedLocations: row.affected_locations,
    departmentId: row.department_id,
    departmentName: row.department_name,
    complaintCount: Number(row.complaint_count ?? 0),
    complaintIds: safeJsonParse<string[]>(row.complaint_ids_json, []),
    complaintSamples: safeJsonParse<AiComplaintSample[]>(row.complaint_samples_json, []),
    dateRangeStart: row.date_range_start,
    dateRangeEnd: row.date_range_end,
    statusDistribution: safeJsonParse<AiStatusDistribution>(row.status_distribution_json, {
      pending: 0,
      inProgress: 0,
      resolved: 0,
      total: 0,
    }),
    progressStage,
    aiSummary: row.ai_summary,
    suggestedAnnouncement: row.suggested_announcement,
    recommendedPriority: priority,
    confidenceScore: Number(row.confidence_score ?? 75),
    generationReason: row.generation_reason,
    reviewStatus,
    rejectionReason: row.rejection_reason,
    adminNotes: row.admin_notes,
    publishedAnnouncementId: row.published_announcement_id,
    reviewedBy: row.reviewed_by,
    reviewedByName: row.reviewed_by_name,
    reviewedAt: row.reviewed_at,
    detectedAt: row.detected_at,
    lastUpdatedAt: row.last_updated_at,
  };
}

async function ensureAiUpdatesTable(): Promise<void> {
  if (globalForAiUpdates.__samadhanAiUpdatesTableReady) return;
  if (!globalForAiUpdates.__samadhanAiUpdatesInitPromise) {
    globalForAiUpdates.__samadhanAiUpdatesInitPromise = (async () => {
      const db = await getDb();
      await db.exec(`
        CREATE TABLE IF NOT EXISTS ai_detected_updates (
          ai_update_id TEXT PRIMARY KEY,
          cluster_key TEXT UNIQUE NOT NULL,
          title TEXT NOT NULL,
          category TEXT NOT NULL,
          affected_locations TEXT NOT NULL,
          department_id TEXT,
          department_name TEXT,
          complaint_count INTEGER NOT NULL,
          complaint_ids_json TEXT NOT NULL,
          complaint_samples_json TEXT NOT NULL,
          date_range_start TEXT NOT NULL,
          date_range_end TEXT NOT NULL,
          status_distribution_json TEXT NOT NULL,
          progress_stage TEXT NOT NULL DEFAULT 'REPORTED',
          ai_summary TEXT NOT NULL,
          suggested_announcement TEXT NOT NULL,
          recommended_priority TEXT NOT NULL DEFAULT 'important',
          confidence_score INTEGER NOT NULL DEFAULT 80,
          generation_reason TEXT NOT NULL,
          review_status TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
          rejection_reason TEXT,
          admin_notes TEXT,
          published_announcement_id TEXT,
          reviewed_by TEXT,
          reviewed_by_name TEXT,
          reviewed_at TEXT,
          detected_at TEXT NOT NULL,
          last_updated_at TEXT NOT NULL
        );
      `);
      globalForAiUpdates.__samadhanAiUpdatesTableReady = true;
    })().catch((err) => {
      globalForAiUpdates.__samadhanAiUpdatesInitPromise = undefined;
      throw err;
    });
  }
  await globalForAiUpdates.__samadhanAiUpdatesInitPromise;
}

function mapCategoryIdToAnnouncementCategory(
  categoryId: string,
  departmentId: string
): AnnouncementCategory {
  if (departmentId === "D002") return "WATER_SUPPLY";
  if (departmentId === "D001" || departmentId === "D005" || departmentId === "D012") {
    return "ROAD_INFRASTRUCTURE";
  }
  if (departmentId === "D003" || departmentId === "D004") return "HEALTH_SANITATION";
  if (["C010", "C017", "C018", "C026", "C030"].includes(categoryId)) {
    return "IMPORTANT_NOTICES";
  }
  return "PUBLIC_ANNOUNCEMENTS";
}

function normalizeLocalityKey(locality: string, taluka: string): string {
  const clean = locality.trim().toLowerCase().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ");
  if (clean && clean !== "unknown" && clean !== "not specified") {
    return clean.slice(0, 40);
  }
  return taluka.trim().toLowerCase() || "nanded";
}

interface GrievanceClusterRow {
  grievance_id: string;
  category_id: string;
  subcategory: string;
  department_id: string;
  department_name: string | null;
  broad_location_taluka: string;
  broad_location_locality: string;
  submission_date: string;
  status: string;
  priority: string;
  complaint_text: string;
  ai_summary: string | null;
  resolution_text: string | null;
  updated_at: string;
}

const CONFIRMED_MAINTENANCE_RE =
  /(scheduled|maintenance|shutdown|valve|outage|diversion|closure|camp|fogging|drive|notice)/i;
const CONFIRMED_WORK_STARTED_RE =
  /(work\s*started|repair\s*started|commenced|team\s*dispatched|crew\s*deployed|repair\s*underway|cleaning\s*started|restoration\s*underway|work\s*in\s*progress)/i;
const CONFIRMED_COMPLETED_RE =
  /(completed|restored|repaired|resumed|cleared|fixed|rectified|resolved\s*permanently|supply\s*restored)/i;

/**
 * Analyses non-sensitive, non-quarantined complaints and ONLY generates
 * AI Update Suggestions when there is confirmed administrative action,
 * scheduled maintenance, ongoing work, or verified completion — never from
 * unverified citizen complaints alone or already-published topics.
 */
export async function runAiCivicUpdateDetection(): Promise<{
  analyzedComplaints: number;
  clustersDetected: number;
  upsertedCount: number;
}> {
  await ensureAiUpdatesTable();
  const db = await getDb();

  // Remove any stale unverified PENDING_REVIEW suggestions before re-evaluating
  await db.run(
    "DELETE FROM ai_detected_updates WHERE review_status = 'PENDING_REVIEW'"
  );

  // Load currently active published announcements to prevent duplicates
  let activePublished: Array<{
    title_en: string;
    category: string;
    affected_areas: string | null;
  }> = [];
  try {
    activePublished = await db.all<{
      title_en: string;
      category: string;
      affected_areas: string | null;
    }>(
      "SELECT title_en, category, affected_areas FROM municipal_announcements WHERE is_active = TRUE"
    );
  } catch {
    activePublished = [];
  }

  // Exclude sensitive/identity-hiding and quarantined complaints to protect citizen privacy
  const rows = await db.all<GrievanceClusterRow>(
    `SELECT g.grievance_id, g.category_id, g.subcategory, g.department_id,
            COALESCE(d.department_name, g.department_id) as department_name,
            g.broad_location_taluka, g.broad_location_locality,
            g.submission_date, g.status, g.priority,
            g.complaint_text, g.ai_summary, g.resolution_text, g.updated_at
     FROM grievances g
     LEFT JOIN departments d ON d.department_id = g.department_id
     WHERE COALESCE(g.is_quarantined, 0) = 0
       AND COALESCE(g.sensitive, 0) = 0
       AND COALESCE(g.identity_hiding, 0) = 0
       AND (
         (g.resolution_text IS NOT NULL AND LENGTH(TRIM(g.resolution_text)) >= 8)
         OR g.status IN ('In Progress', 'Resolved', 'Closed')
       )
     ORDER BY g.updated_at DESC
     LIMIT 1000`
  );

  // Group by category_id + taluka + normalized locality
  const groups = new Map<string, GrievanceClusterRow[]>();
  for (const row of rows) {
    const locKey = normalizeLocalityKey(
      row.broad_location_locality || "",
      row.broad_location_taluka || ""
    );
    const key = `${row.category_id}::${(row.broad_location_taluka || "Nanded").toLowerCase()}::${locKey}`;
    const list = groups.get(key);
    if (list) list.push(row);
    else groups.set(key, [row]);
  }

  const now = new Date().toISOString();
  let upsertedCount = 0;
  let clustersDetected = 0;

  for (const [clusterKey, list] of groups.entries()) {
    const first = list[0];
    const localityDisplay = first.broad_location_locality?.trim() || first.broad_location_taluka;
    const areaDisplay =
      first.broad_location_locality &&
      first.broad_location_taluka &&
      !first.broad_location_locality
        .toLowerCase()
        .includes(first.broad_location_taluka.toLowerCase())
        ? `${first.broad_location_locality}, ${first.broad_location_taluka}`
        : localityDisplay;

    let pending = 0;
    let inProgress = 0;
    let resolved = 0;
    let criticalCount = 0;
    let confirmedMaintenanceCount = 0;
    let confirmedWorkStartedCount = 0;
    let confirmedCompletedCount = 0;
    let latestDevDate = "";

    const dates = list.map((r) => r.submission_date).filter(Boolean).sort();
    const dateStart = dates[0] ?? now.slice(0, 10);
    const dateEnd = dates[dates.length - 1] ?? now.slice(0, 10);

    for (const r of list) {
      if (r.priority === "CRITICAL" || r.priority === "HIGH") criticalCount++;
      const remark = (r.resolution_text ?? "").trim();
      const devDate = (r.updated_at || r.submission_date || "").slice(0, 10);
      if (devDate > latestDevDate) latestDevDate = devDate;

      if (r.status === "Resolved" || r.status === "Closed") {
        resolved++;
        if (remark && CONFIRMED_COMPLETED_RE.test(remark)) {
          confirmedCompletedCount++;
        }
      } else if (r.status === "In Progress") {
        inProgress++;
        if (remark && CONFIRMED_WORK_STARTED_RE.test(remark)) {
          confirmedWorkStartedCount++;
        } else if (remark && CONFIRMED_MAINTENANCE_RE.test(remark)) {
          confirmedMaintenanceCount++;
        }
      } else {
        pending++;
        if (remark && CONFIRMED_MAINTENANCE_RE.test(remark)) {
          confirmedMaintenanceCount++;
        }
      }
    }

    // STRICT FILTER: Require confirmed administrative remark/development
    // Never generate suggestions from unverified citizen complaints alone.
    const hasConfirmedDevelopment =
      confirmedMaintenanceCount > 0 ||
      confirmedWorkStartedCount > 0 ||
      (confirmedCompletedCount >= 2 && resolved >= 2);

    if (!hasConfirmedDevelopment) {
      continue;
    }

    const total = list.length;
    const annCategory = mapCategoryIdToAnnouncementCategory(
      first.category_id,
      first.department_id
    );
    const deptName = first.department_name || first.department_id;
    const subcat = first.subcategory || "Civic Service";

    // Duplicate prevention against already-published active announcements
    const normArea = localityDisplay.toLowerCase();
    const alreadyCovered = activePublished.some((pub) => {
      if (pub.category !== annCategory) return false;
      const pubAreas = (pub.affected_areas ?? "").toLowerCase();
      const pubTitle = pub.title_en.toLowerCase();
      return pubAreas.includes(normArea) || pubTitle.includes(normArea);
    });
    if (alreadyCovered) {
      continue;
    }

    let progressStage: AiProgressStage = "ACTION_INITIATED";
    let title = "";
    let suggestedAnnouncement = "";
    let generationReason = "";

    if (confirmedMaintenanceCount > 0) {
      progressStage = "ACTION_INITIATED";
      title = `${subcat} Maintenance Scheduled in ${localityDisplay}`;
      suggestedAnnouncement = `Confirmed by ${deptName}: Scheduled ${subcat.toLowerCase()} maintenance/service activity is planned for ${areaDisplay}. Citizens are advised to plan accordingly and follow official NMC updates.`;
      generationReason = `Verified Departmental Remark • ${deptName} (${confirmedMaintenanceCount} confirmed maintenance notice(s))`;
    } else if (confirmedWorkStartedCount > 0) {
      progressStage = "WORK_IN_PROGRESS";
      title = `${subcat} Repair Work Commences in ${localityDisplay}`;
      suggestedAnnouncement = `Confirmed by ${deptName}: Field teams have commenced ${subcat.toLowerCase()} repair and restoration work in ${areaDisplay}.`;
      generationReason = `Official Department Progress • ${deptName} (${confirmedWorkStartedCount} confirmed work-started update(s))`;
    } else {
      progressStage = "RESOLVED";
      title = `${subcat} Work Completed in ${localityDisplay}`;
      suggestedAnnouncement = `Confirmed by ${deptName}: ${subcat} restoration and repair work in ${areaDisplay} has been completed (${resolved} resolved case(s)).`;
      generationReason = `Verified Resolution Record • ${deptName} (${confirmedCompletedCount} confirmed completion(s))`;
    }

    clustersDetected++;
    if (clustersDetected > 12) break;

    const recommendedPriority: AnnouncementPriority =
      criticalCount >= 2 || annCategory === "IMPORTANT_NOTICES"
        ? "important"
        : "normal";

    const confidenceScore = Math.min(96, 82 + confirmedMaintenanceCount * 3 + confirmedWorkStartedCount * 3 + confirmedCompletedCount * 2);

    const complaintIds = list.map((r) => r.grievance_id);
    const complaintSamples: AiComplaintSample[] = list.slice(0, 6).map((r) => ({
      grievanceId: r.grievance_id,
      subcategory: r.subcategory,
      description: (r.ai_summary || r.complaint_text || "").slice(0, 220),
      status: r.status,
      priority: r.priority,
      submissionDate: r.submission_date,
      locality: r.broad_location_locality || r.broad_location_taluka,
      resolutionText: r.resolution_text,
    }));

    const existing = await db.get<{
      ai_update_id: string;
      review_status: string;
      progress_stage: string;
    }>(
      "SELECT ai_update_id, review_status, progress_stage FROM ai_detected_updates WHERE cluster_key = ?",
      clusterKey
    );

    if (existing) {
      if (
        existing.review_status === "APPROVED" ||
        existing.review_status === "REJECTED"
      ) {
        if (existing.progress_stage === progressStage) continue;
      }

      await db.run(
        `UPDATE ai_detected_updates
         SET title = ?, category = ?, affected_locations = ?,
             department_id = ?, department_name = ?, complaint_count = ?,
             complaint_ids_json = ?, complaint_samples_json = ?,
             date_range_start = ?, date_range_end = ?, status_distribution_json = ?,
             progress_stage = ?, ai_summary = ?, suggested_announcement = ?,
             recommended_priority = ?, confidence_score = ?, generation_reason = ?,
             last_updated_at = ?
         WHERE cluster_key = ?`,
        title,
        annCategory,
        areaDisplay,
        first.department_id,
        deptName,
        total,
        JSON.stringify(complaintIds),
        JSON.stringify(complaintSamples),
        dateStart,
        latestDevDate || dateEnd,
        JSON.stringify({ pending, inProgress, resolved, total }),
        progressStage,
        suggestedAnnouncement,
        suggestedAnnouncement,
        recommendedPriority,
        confidenceScore,
        generationReason,
        now,
        clusterKey
      );
      upsertedCount++;
    } else {
      const aiUpdateId = `AIU-${new Date().getUTCFullYear()}-${Math.random()
        .toString(36)
        .slice(2, 7)
        .toUpperCase()}`;

      await db.run(
        `INSERT INTO ai_detected_updates (
          ai_update_id, cluster_key, title, category, affected_locations,
          department_id, department_name, complaint_count,
          complaint_ids_json, complaint_samples_json,
          date_range_start, date_range_end, status_distribution_json,
          progress_stage, ai_summary, suggested_announcement,
          recommended_priority, confidence_score, generation_reason,
          review_status, detected_at, last_updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_REVIEW', ?, ?)`,
        aiUpdateId,
        clusterKey,
        title,
        annCategory,
        areaDisplay,
        first.department_id,
        deptName,
        total,
        JSON.stringify(complaintIds),
        JSON.stringify(complaintSamples),
        dateStart,
        latestDevDate || dateEnd,
        JSON.stringify({ pending, inProgress, resolved, total }),
        progressStage,
        suggestedAnnouncement,
        suggestedAnnouncement,
        recommendedPriority,
        confidenceScore,
        generationReason,
        now,
        now
      );
      upsertedCount++;
    }
  }

  invalidateCache(["admin:ai_updates"]);

  return {
    analyzedComplaints: rows.length,
    clustersDetected,
    upsertedCount,
  };
}

/**
 * Throttled non-blocking trigger for complaint submissions and status updates.
 */
export function triggerLightweightCivicDetection() {
  const nowMs = Date.now();
  if (
    globalForAiUpdates.__samadhanAiLastTriggerMs &&
    nowMs - globalForAiUpdates.__samadhanAiLastTriggerMs < 60_000
  ) {
    return;
  }
  globalForAiUpdates.__samadhanAiLastTriggerMs = nowMs;
  void runAiCivicUpdateDetection().catch(() => {});
}

export async function listAdminAiDetectedUpdates(
  session: SessionContext,
  forceDetect = false
) {
  if (!session.isAuthenticated || !session.userId) {
    return { ok: false as const, error: "Authentication required.", httpStatus: 401 };
  }
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Admin access required.", httpStatus: 403 };
  }

  await ensureAiUpdatesTable();
  const db = await getDb();

  if (forceDetect) {
    await runAiCivicUpdateDetection();
    invalidateCache(["admin:ai_updates"]);
  } else {
    const cntRow = await db.get<{ cnt: number }>(
      "SELECT COUNT(*) as cnt FROM ai_detected_updates"
    );
    if ((cntRow?.cnt ?? 0) === 0) {
      await runAiCivicUpdateDetection();
      invalidateCache(["admin:ai_updates"]);
    }
  }

  return getCachedSWR("admin:ai_updates:list", 20_000, 60_000, async () => {
    const rows = await db.all<AiDetectedUpdateRow>(
      "SELECT * FROM ai_detected_updates ORDER BY complaint_count DESC, last_updated_at DESC"
    );
    const updates = rows.map(rowToRecord);
    const pendingCount = updates.filter(
      (u) => u.reviewStatus === "PENDING_REVIEW" || u.reviewStatus === "VERIFICATION_REQUESTED"
    ).length;
    return {
      ok: true as const,
      updates,
      pendingCount,
    };
  });
}

export async function reviewAiDetectedUpdate(
  session: SessionContext,
  input: AiUpdateActionInput
) {
  if (!session.isAuthenticated || !session.userId) {
    return { ok: false as const, error: "Authentication required.", httpStatus: 401 };
  }
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Only ADMIN users can review AI updates.", httpStatus: 403 };
  }

  await ensureAiUpdatesTable();
  const db = await getDb();
  const existing = await db.get<AiDetectedUpdateRow>(
    "SELECT * FROM ai_detected_updates WHERE ai_update_id = ?",
    input.aiUpdateId
  );
  if (!existing) {
    return { ok: false as const, error: "AI-detected update not found.", httpStatus: 404 };
  }

  const now = new Date().toISOString();

  if (input.action === "REJECT") {
    const reason = (input.rejectionReason ?? "").trim();
    if (reason.length < 3) {
      return { ok: false as const, error: "Please provide a rejection reason.", httpStatus: 400 };
    }
    await db.run(
      `UPDATE ai_detected_updates
       SET review_status = 'REJECTED', rejection_reason = ?, reviewed_by = ?, reviewed_by_name = ?, reviewed_at = ?, last_updated_at = ?
       WHERE ai_update_id = ?`,
      reason,
      session.userId,
      session.actorName,
      now,
      now,
      existing.ai_update_id
    );
    invalidateCache(["admin:ai_updates"]);
    return { ok: true as const, reviewStatus: "REJECTED" as const };
  }

  if (input.action === "REQUEST_VERIFICATION") {
    await db.run(
      `UPDATE ai_detected_updates
       SET review_status = 'VERIFICATION_REQUESTED', admin_notes = ?, reviewed_by = ?, reviewed_by_name = ?, reviewed_at = ?, last_updated_at = ?
       WHERE ai_update_id = ?`,
      (input.adminNotes ?? "").trim() || "Marked for departmental verification.",
      session.userId,
      session.actorName,
      now,
      now,
      existing.ai_update_id
    );
    invalidateCache(["admin:ai_updates"]);
    return { ok: true as const, reviewStatus: "VERIFICATION_REQUESTED" as const };
  }

  if (input.action === "SAVE_DRAFT") {
    const title = (input.title ?? existing.title).trim();
    const suggestedAnnouncement = (
      input.description ?? existing.suggested_announcement
    ).trim();
    const category =
      input.category && ANNOUNCEMENT_CATEGORIES.includes(input.category)
        ? input.category
        : existing.category;
    const priority = input.priority ?? existing.recommended_priority;

    await db.run(
      `UPDATE ai_detected_updates
       SET title = ?, suggested_announcement = ?, category = ?, recommended_priority = ?,
           admin_notes = ?, review_status = 'DRAFT', reviewed_by = ?, reviewed_by_name = ?, reviewed_at = ?, last_updated_at = ?
       WHERE ai_update_id = ?`,
      title,
      suggestedAnnouncement,
      category,
      priority,
      (input.adminNotes ?? "").trim() || null,
      session.userId,
      session.actorName,
      now,
      now,
      existing.ai_update_id
    );
    invalidateCache(["admin:ai_updates"]);
    return { ok: true as const, reviewStatus: "DRAFT" as const };
  }

  // APPROVE_AND_PUBLISH
  const titleEn = (input.title ?? existing.title).trim();
  const descriptionEn = (input.description ?? existing.suggested_announcement).trim();
  const category: AnnouncementCategory =
    input.category && ANNOUNCEMENT_CATEGORIES.includes(input.category)
      ? input.category
      : ANNOUNCEMENT_CATEGORIES.includes(existing.category as AnnouncementCategory)
        ? (existing.category as AnnouncementCategory)
        : "PUBLIC_ANNOUNCEMENTS";

  const priority: AnnouncementPriority =
    input.priority === "urgent" || input.priority === "important" || input.priority === "normal"
      ? input.priority
      : existing.recommended_priority === "urgent"
        ? "urgent"
        : existing.recommended_priority === "important"
          ? "important"
          : "normal";

  const createdRes = await createAnnouncement(session, {
    titleEn,
    descriptionEn,
    category,
    priority,
    publishedAt: (input.publishedAt ?? "").trim() || now,
    expiresAt: (input.expiresAt ?? "").trim() || null,
    sourceUrl: (input.sourceUrl ?? "").trim() || null,
    affectedAreas: (input.affectedAreas ?? existing.affected_locations).trim() || null,
    additionalInfo: (input.additionalInfo ?? "").trim() || null,
    isActive: true,
    isSample: false,
  });

  if (!createdRes.ok) {
    return createdRes;
  }

  const publishedId = createdRes.announcement?.id ?? null;

  await db.run(
    `UPDATE ai_detected_updates
     SET review_status = 'APPROVED', title = ?, suggested_announcement = ?,
         category = ?, recommended_priority = ?, published_announcement_id = ?,
         reviewed_by = ?, reviewed_by_name = ?, reviewed_at = ?, last_updated_at = ?
     WHERE ai_update_id = ?`,
    titleEn,
    descriptionEn,
    category,
    priority,
    publishedId,
    session.userId,
    session.actorName,
    now,
    now,
    existing.ai_update_id
  );

  invalidateCache(["admin:ai_updates", "meta:public_announcements"]);
  return {
    ok: true as const,
    reviewStatus: "APPROVED" as const,
    announcement: createdRes.announcement,
  };
}
