import fs from "node:fs";
import path from "node:path";
import { getDb, UPLOADS_DIR } from "@/lib/db";
import {
  ANNOUNCEMENT_CATEGORIES,
  mapSuggestionToAnnouncementCategory,
  SUGGESTION_CATEGORIES,
  type AnnouncementCategory,
  type AnnouncementPriority,
  type SuggestionCategory,
  type SuggestionStatus,
  type UpdateSuggestionRecord,
} from "@/lib/announcements";
import { createAnnouncement } from "@/lib/announcements-service";
import { getCachedSWR, invalidateCache } from "@/lib/server-cache";
import { downloadStorageObject, GRIEVANCE_UPLOADS_BUCKET, uploadStorageObject } from "@/lib/supabase";
import type { SessionContext } from "@/lib/types";

interface SuggestionRow {
  suggestion_id: string;
  title: string;
  category: string;
  affected_location: string;
  description: string;
  expected_date: string | null;
  expected_end_date: string | null;
  information_source: string | null;
  additional_remarks: string | null;
  contact_info: string | null;
  attachment_name: string | null;
  attachment_mime: string | null;
  attachment_size: number | null;
  attachment_path: string | null;
  citizen_user_id: string;
  citizen_name: string;
  status: string;
  admin_info_request: string | null;
  rejection_reason: string | null;
  reviewed_by: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  published_announcement_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateSuggestionInput {
  title: string;
  category: SuggestionCategory;
  affectedLocation: string;
  description: string;
  expectedDate?: string | null;
  expectedEndDate?: string | null;
  informationSource?: string | null;
  additionalRemarks?: string | null;
  contactInfo?: string | null;
  attachment?: File | null;
}

export interface AdminSuggestionActionInput {
  suggestionId: string;
  action: "APPROVE_AND_PUBLISH" | "REJECT" | "REQUEST_INFO";
  // For APPROVE_AND_PUBLISH
  title?: string;
  description?: string;
  category?: AnnouncementCategory;
  priority?: AnnouncementPriority;
  publishedAt?: string;
  expiresAt?: string | null;
  sourceUrl?: string | null;
  affectedAreas?: string | null;
  additionalInfo?: string | null;
  // For REJECT
  rejectionReason?: string;
  // For REQUEST_INFO
  infoRequest?: string;
}

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB

const globalForSuggestions = globalThis as typeof globalThis & {
  __samadhanSuggestionsTableReady?: boolean;
  __samadhanSuggestionsInitPromise?: Promise<void>;
};

function rowToSuggestion(row: SuggestionRow): UpdateSuggestionRecord {
  const validCategories = new Set(SUGGESTION_CATEGORIES.map((c) => c.id));
  const category: SuggestionCategory = validCategories.has(row.category as SuggestionCategory)
    ? (row.category as SuggestionCategory)
    : "OTHER_DISTRICT_UPDATES";

  const status: SuggestionStatus =
    row.status === "APPROVED" ||
    row.status === "REJECTED" ||
    row.status === "MORE_INFO_REQUESTED"
      ? row.status
      : "PENDING";

  return {
    suggestionId: row.suggestion_id,
    title: row.title,
    category,
    affectedLocation: row.affected_location,
    description: row.description,
    expectedDate: row.expected_date,
    expectedEndDate: row.expected_end_date,
    informationSource: row.information_source,
    additionalRemarks: row.additional_remarks,
    contactInfo: row.contact_info,
    attachmentName: row.attachment_name,
    attachmentMime: row.attachment_mime,
    attachmentSize: row.attachment_size,
    hasAttachment: Boolean(row.attachment_path),
    citizenUserId: row.citizen_user_id,
    citizenName: row.citizen_name,
    status,
    adminInfoRequest: row.admin_info_request,
    rejectionReason: row.rejection_reason,
    reviewedBy: row.reviewed_by,
    reviewedByName: row.reviewed_by_name,
    reviewedAt: row.reviewed_at,
    publishedAnnouncementId: row.published_announcement_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function ensureSuggestionsTable(): Promise<void> {
  if (globalForSuggestions.__samadhanSuggestionsTableReady) return;
  if (!globalForSuggestions.__samadhanSuggestionsInitPromise) {
    globalForSuggestions.__samadhanSuggestionsInitPromise = (async () => {
      const db = await getDb();
      await db.exec(`
        CREATE TABLE IF NOT EXISTS update_suggestions (
          suggestion_id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          category TEXT NOT NULL,
          affected_location TEXT NOT NULL,
          description TEXT NOT NULL,
          expected_date TEXT,
          expected_end_date TEXT,
          information_source TEXT,
          additional_remarks TEXT,
          contact_info TEXT,
          attachment_name TEXT,
          attachment_mime TEXT,
          attachment_size INTEGER,
          attachment_path TEXT,
          citizen_user_id TEXT NOT NULL,
          citizen_name TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'PENDING',
          admin_info_request TEXT,
          rejection_reason TEXT,
          reviewed_by TEXT,
          reviewed_by_name TEXT,
          reviewed_at TEXT,
          published_announcement_id TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
      globalForSuggestions.__samadhanSuggestionsTableReady = true;
    })().catch((err) => {
      globalForSuggestions.__samadhanSuggestionsInitPromise = undefined;
      throw err;
    });
  }
  await globalForSuggestions.__samadhanSuggestionsInitPromise;
}

async function writeSuggestionAudit(
  actorId: string,
  actorName: string,
  action: string,
  targetId: string,
  details: Record<string, unknown>
) {
  try {
    const db = await getDb();
    await db.run(
      `INSERT INTO system_audit_events (event_id, actor_user_id, actor_role, actor_name, action, target_type, target_id, details_json, created_at)
       VALUES (?, ?, 'ADMIN', ?, ?, 'UPDATE_SUGGESTION', ?, ?, ?)`,
      `SYS-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      actorId,
      actorName,
      action,
      targetId,
      JSON.stringify(details),
      new Date().toISOString()
    );
  } catch {
    // Non-fatal if system_audit_events is absent in custom setups
  }
}

export async function createCitizenSuggestion(
  session: SessionContext,
  input: CreateSuggestionInput
) {
  if (!session.isAuthenticated || !session.userId) {
    return {
      ok: false as const,
      error: "Please sign in to submit an update suggestion.",
      httpStatus: 401,
    };
  }

  const title = (input.title ?? "").trim();
  const description = (input.description ?? "").trim();
  const affectedLocation = (input.affectedLocation ?? "").trim();
  const validCategories = new Set(SUGGESTION_CATEGORIES.map((c) => c.id));

  if (title.length < 5) {
    return {
      ok: false as const,
      error: "Update title must be at least 5 characters.",
      httpStatus: 400,
    };
  }
  if (description.length < 10) {
    return {
      ok: false as const,
      error: "Detailed description must be at least 10 characters.",
      httpStatus: 400,
    };
  }
  if (affectedLocation.length < 2) {
    return {
      ok: false as const,
      error: "Please specify the affected location or area.",
      httpStatus: 400,
    };
  }
  if (!validCategories.has(input.category)) {
    return { ok: false as const, error: "Invalid suggestion category.", httpStatus: 400 };
  }

  let attachmentName: string | null = null;
  let attachmentMime: string | null = null;
  let attachmentSize: number | null = null;
  let attachmentBuffer: Buffer | null = null;

  if (input.attachment && input.attachment.size > 0) {
    if (!ALLOWED_MIME_TYPES.has(input.attachment.type)) {
      return {
        ok: false as const,
        error: "Only JPG, PNG, WebP images and PDF documents are allowed.",
        httpStatus: 400,
      };
    }
    if (input.attachment.size > MAX_ATTACHMENT_BYTES) {
      return {
        ok: false as const,
        error: "Attachment size must not exceed 5 MB.",
        httpStatus: 400,
      };
    }
    attachmentName = input.attachment.name.replace(/[^\w.\- ]/g, "_") || "attachment";
    attachmentMime = input.attachment.type;
    attachmentSize = input.attachment.size;
    attachmentBuffer = Buffer.from(await input.attachment.arrayBuffer());
  }

  await ensureSuggestionsTable();
  const db = await getDb();

  // Duplicate submission guard (same citizen + exact title within 10 minutes)
  const tenMinAgo = new Date(Date.now() - 10 * 60_000).toISOString();
  const duplicate = await db.get<{ suggestion_id: string }>(
    `SELECT suggestion_id FROM update_suggestions
     WHERE citizen_user_id = ? AND LOWER(title) = LOWER(?) AND status = 'PENDING' AND created_at >= ?
     LIMIT 1`,
    session.userId,
    title,
    tenMinAgo
  );
  if (duplicate) {
    return {
      ok: false as const,
      error: `A similar suggestion (${duplicate.suggestion_id}) was already submitted recently and is pending review.`,
      httpStatus: 409,
    };
  }

  const now = new Date().toISOString();
  const suggestionId = `SUG-${new Date().getUTCFullYear()}-${Date.now().toString().slice(-6)}`;
  let attachmentPath: string | null = null;

  if (attachmentBuffer && attachmentName && attachmentMime) {
    const relStoragePath = `suggestions/${suggestionId}/${attachmentName}`;
    const uploadedToSupabase = await uploadStorageObject(
      GRIEVANCE_UPLOADS_BUCKET,
      relStoragePath,
      attachmentBuffer,
      attachmentMime
    ).catch(() => false);

    if (uploadedToSupabase) {
      attachmentPath = relStoragePath;
    } else {
      const dir = path.join(UPLOADS_DIR, "suggestions", suggestionId);
      fs.mkdirSync(dir, { recursive: true });
      const diskPath = path.join(dir, attachmentName);
      fs.writeFileSync(diskPath, attachmentBuffer);
      attachmentPath = path.relative(process.cwd(), diskPath);
    }
  }

  await db.run(
    `INSERT INTO update_suggestions (
      suggestion_id, title, category, affected_location, description,
      expected_date, expected_end_date, information_source, additional_remarks, contact_info,
      attachment_name, attachment_mime, attachment_size, attachment_path,
      citizen_user_id, citizen_name, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)`,
    suggestionId,
    title,
    input.category,
    affectedLocation,
    description,
    (input.expectedDate ?? "").trim() || null,
    (input.expectedEndDate ?? "").trim() || null,
    (input.informationSource ?? "").trim() || null,
    (input.additionalRemarks ?? "").trim() || null,
    (input.contactInfo ?? "").trim() || null,
    attachmentName,
    attachmentMime,
    attachmentSize,
    attachmentPath,
    session.userId,
    session.actorName || "Citizen",
    now,
    now
  );

  invalidateCache(["admin:suggestions"]);

  const created = await db.get<SuggestionRow>(
    "SELECT * FROM update_suggestions WHERE suggestion_id = ?",
    suggestionId
  );

  return {
    ok: true as const,
    suggestion: created ? rowToSuggestion(created) : null,
  };
}

export async function listMySuggestions(session: SessionContext) {
  if (!session.isAuthenticated || !session.userId) {
    return { ok: false as const, error: "Authentication required.", httpStatus: 401 };
  }
  await ensureSuggestionsTable();
  const db = await getDb();
  const rows = await db.all<SuggestionRow>(
    `SELECT * FROM update_suggestions
     WHERE citizen_user_id = ?
     ORDER BY created_at DESC`,
    session.userId
  );
  return {
    ok: true as const,
    suggestions: rows.map(rowToSuggestion),
  };
}

export async function respondToSuggestionInfoRequest(
  session: SessionContext,
  suggestionId: string,
  responseText: string
) {
  if (!session.isAuthenticated || !session.userId) {
    return { ok: false as const, error: "Authentication required.", httpStatus: 401 };
  }
  const cleanReply = responseText.trim();
  if (cleanReply.length < 3) {
    return { ok: false as const, error: "Please provide additional details.", httpStatus: 400 };
  }

  await ensureSuggestionsTable();
  const db = await getDb();
  const existing = await db.get<SuggestionRow>(
    "SELECT * FROM update_suggestions WHERE suggestion_id = ?",
    suggestionId
  );
  if (!existing) {
    return { ok: false as const, error: "Suggestion not found.", httpStatus: 404 };
  }
  if (existing.citizen_user_id !== session.userId) {
    return { ok: false as const, error: "Forbidden.", httpStatus: 403 };
  }

  const mergedRemarks = existing.additional_remarks
    ? `${existing.additional_remarks}\n\n[Citizen Follow-up]: ${cleanReply}`
    : `[Citizen Follow-up]: ${cleanReply}`;

  await db.run(
    `UPDATE update_suggestions
     SET additional_remarks = ?, status = 'PENDING', updated_at = ?
     WHERE suggestion_id = ?`,
    mergedRemarks,
    new Date().toISOString(),
    suggestionId
  );

  invalidateCache(["admin:suggestions"]);
  return { ok: true as const };
}

export async function listAdminSuggestions(session: SessionContext) {
  if (!session.isAuthenticated || !session.userId) {
    return { ok: false as const, error: "Authentication required.", httpStatus: 401 };
  }
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Admin access required.", httpStatus: 403 };
  }

  return getCachedSWR("admin:suggestions:list", 15_000, 60_000, async () => {
    await ensureSuggestionsTable();
    const db = await getDb();
    const rows = await db.all<SuggestionRow>(
      "SELECT * FROM update_suggestions ORDER BY created_at DESC"
    );
    const suggestions = rows.map(rowToSuggestion);
    const pendingCount = suggestions.filter(
      (s) => s.status === "PENDING" || s.status === "MORE_INFO_REQUESTED"
    ).length;
    return {
      ok: true as const,
      suggestions,
      pendingCount,
    };
  });
}

export async function reviewCitizenSuggestion(
  session: SessionContext,
  input: AdminSuggestionActionInput
) {
  if (!session.isAuthenticated || !session.userId) {
    return { ok: false as const, error: "Authentication required.", httpStatus: 401 };
  }
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Only ADMIN users can review suggestions.", httpStatus: 403 };
  }

  await ensureSuggestionsTable();
  const db = await getDb();
  const existing = await db.get<SuggestionRow>(
    "SELECT * FROM update_suggestions WHERE suggestion_id = ?",
    input.suggestionId
  );
  if (!existing) {
    return { ok: false as const, error: "Suggestion not found.", httpStatus: 404 };
  }

  const now = new Date().toISOString();

  if (input.action === "REJECT") {
    const reason = (input.rejectionReason ?? "").trim();
    if (reason.length < 3) {
      return { ok: false as const, error: "Please provide a rejection reason.", httpStatus: 400 };
    }
    await db.run(
      `UPDATE update_suggestions
       SET status = 'REJECTED', rejection_reason = ?, reviewed_by = ?, reviewed_by_name = ?, reviewed_at = ?, updated_at = ?
       WHERE suggestion_id = ?`,
      reason,
      session.userId,
      session.actorName,
      now,
      now,
      existing.suggestion_id
    );
    await writeSuggestionAudit(session.userId, session.actorName, "REJECT_SUGGESTION", existing.suggestion_id, {
      reason,
    });
    invalidateCache(["admin:suggestions"]);
    return { ok: true as const, status: "REJECTED" as const };
  }

  if (input.action === "REQUEST_INFO") {
    const infoRequest = (input.infoRequest ?? "").trim();
    if (infoRequest.length < 3) {
      return {
        ok: false as const,
        error: "Please specify what additional information is needed.",
        httpStatus: 400,
      };
    }
    await db.run(
      `UPDATE update_suggestions
       SET status = 'MORE_INFO_REQUESTED', admin_info_request = ?, reviewed_by = ?, reviewed_by_name = ?, reviewed_at = ?, updated_at = ?
       WHERE suggestion_id = ?`,
      infoRequest,
      session.userId,
      session.actorName,
      now,
      now,
      existing.suggestion_id
    );
    await writeSuggestionAudit(
      session.userId,
      session.actorName,
      "REQUEST_INFO_SUGGESTION",
      existing.suggestion_id,
      { infoRequest }
    );
    invalidateCache(["admin:suggestions"]);
    return { ok: true as const, status: "MORE_INFO_REQUESTED" as const };
  }

  // APPROVE_AND_PUBLISH
  const titleEn = (input.title ?? existing.title).trim();
  const descriptionEn = (input.description ?? existing.description).trim();
  const mappedCategory = mapSuggestionToAnnouncementCategory(
    existing.category as SuggestionCategory
  );
  const category: AnnouncementCategory =
    input.category && ANNOUNCEMENT_CATEGORIES.includes(input.category)
      ? input.category
      : mappedCategory;

  const priority: AnnouncementPriority =
    input.priority === "urgent"
      ? "urgent"
      : input.priority === "important"
        ? "important"
        : "normal";

  const publishedAt =
    (input.publishedAt ?? "").trim() ||
    (existing.expected_date ? `${existing.expected_date}T09:00:00+05:30` : now);
  const expiresAt =
    input.expiresAt !== undefined
      ? (input.expiresAt ?? "").trim() || null
      : existing.expected_end_date
        ? `${existing.expected_end_date}T23:59:59+05:30`
        : null;

  const attachmentUrl = existing.attachment_path
    ? `/api/announcement-suggestions/${encodeURIComponent(existing.suggestion_id)}/attachment`
    : null;

  const createdRes = await createAnnouncement(session, {
    titleEn,
    descriptionEn,
    category,
    priority,
    publishedAt,
    expiresAt,
    sourceUrl: (input.sourceUrl ?? "").trim() || null,
    affectedAreas: (input.affectedAreas ?? existing.affected_location).trim() || null,
    additionalInfo:
      (input.additionalInfo ?? existing.additional_remarks ?? "").trim() || null,
    attachmentUrl,
    isActive: true,
    isSample: false,
  });

  if (!createdRes.ok) {
    return createdRes;
  }

  const publishedId = createdRes.announcement?.id ?? null;

  await db.run(
    `UPDATE update_suggestions
     SET status = 'APPROVED', reviewed_by = ?, reviewed_by_name = ?, reviewed_at = ?, published_announcement_id = ?, updated_at = ?
     WHERE suggestion_id = ?`,
    session.userId,
    session.actorName,
    now,
    publishedId,
    now,
    existing.suggestion_id
  );

  await writeSuggestionAudit(
    session.userId,
    session.actorName,
    "APPROVE_AND_PUBLISH_SUGGESTION",
    existing.suggestion_id,
    { publishedAnnouncementId: publishedId, category, priority }
  );

  invalidateCache(["admin:suggestions", "meta:public_announcements"]);
  return {
    ok: true as const,
    status: "APPROVED" as const,
    announcement: createdRes.announcement,
  };
}

export async function getSuggestionAttachmentFile(
  session: SessionContext,
  suggestionId: string
) {
  await ensureSuggestionsTable();
  const db = await getDb();
  const row = await db.get<SuggestionRow>(
    "SELECT * FROM update_suggestions WHERE suggestion_id = ?",
    suggestionId
  );
  if (!row || !row.attachment_path) {
    return { ok: false as const, error: "Attachment not found.", httpStatus: 404 };
  }

  const isPublished = row.status === "APPROVED" && Boolean(row.published_announcement_id);
  const isOwner = Boolean(session.isAuthenticated && session.userId === row.citizen_user_id);
  const isAdmin = Boolean(session.isAuthenticated && session.role === "ADMIN");

  if (!isPublished && !isOwner && !isAdmin) {
    return { ok: false as const, error: "Forbidden.", httpStatus: 403 };
  }

  let data = await downloadStorageObject(GRIEVANCE_UPLOADS_BUCKET, row.attachment_path).catch(
    () => null
  );
  if (!data) {
    const rootDir = path.resolve(process.cwd());
    const fullPath = path.resolve(rootDir, row.attachment_path);
    if (fullPath.startsWith(rootDir + path.sep) && fs.existsSync(fullPath)) {
      data = fs.readFileSync(fullPath);
    }
  }

  if (!data) {
    return { ok: false as const, error: "Attachment file unavailable.", httpStatus: 404 };
  }

  return {
    ok: true as const,
    data,
    mimeType: row.attachment_mime || "application/octet-stream",
    fileName: row.attachment_name || "attachment",
  };
}
