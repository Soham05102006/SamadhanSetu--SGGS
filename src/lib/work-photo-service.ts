import crypto from "node:crypto";
import path from "node:path";
import { canAccessGrievance, getEffectiveDeptScope } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  downloadStorageObject,
  GRIEVANCE_UPLOADS_BUCKET,
  uploadStorageObject,
} from "@/lib/supabase";
import type { SessionContext } from "@/lib/types";

export type WorkPhotoCategory = "BEFORE" | "PROGRESS" | "AFTER";
export type WorkPhotoVerificationStatus =
  | "PENDING"
  | "APPROVED"
  | "REJECTED"
  | "MORE_PHOTOS_REQUESTED";

export interface WorkPhotoRecordDTO {
  photo_id: string;
  grievance_id: string;
  category: WorkPhotoCategory;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  description: string;
  uploaded_by_user_id: string;
  uploaded_by_role: string;
  uploaded_at: string;
  verification_status: WorkPhotoVerificationStatus;
  verified_by_officer_id: string | null;
  verified_by_name: string | null;
  verified_at: string | null;
  verification_note: string | null;
  url: string;
}

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const MAX_BATCH_PHOTOS = 6;
const ALLOWED_EXT = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const ALLOWED_MIME = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

let workPhotoTableEnsured = false;
export async function ensureWorkPhotosTable() {
  if (workPhotoTableEnsured) return;
  const db = await getDb();
  await db.exec(`
    CREATE TABLE IF NOT EXISTS work_photos (
      photo_id TEXT PRIMARY KEY,
      grievance_id TEXT NOT NULL REFERENCES grievances(grievance_id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      storage_key TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      uploaded_by_user_id TEXT NOT NULL,
      uploaded_by_role TEXT NOT NULL,
      uploaded_at TEXT NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'PENDING',
      verified_by_officer_id TEXT,
      verified_by_name TEXT,
      verified_at TEXT,
      verification_note TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_work_photos_grv_cat ON work_photos(grievance_id, category, uploaded_at DESC);
  `);
  workPhotoTableEnsured = true;
}

export function validateImageMagicBytes(ext: string, mimeType: string, buffer: Buffer): boolean {
  const cleanExt = ext.toLowerCase();
  const cleanMime = mimeType.toLowerCase();
  if (!ALLOWED_EXT.has(cleanExt)) return false;
  if (cleanMime && !ALLOWED_MIME.has(cleanMime)) return false;

  const isJpeg =
    buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer.length >= 4 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP";

  if ((cleanExt === ".jpg" || cleanExt === ".jpeg") && !isJpeg) return false;
  if (cleanExt === ".png" && !isPng) return false;
  if (cleanExt === ".webp" && !isWebp) return false;
  return true;
}

async function getGrievanceScopeRow(grievanceId: string) {
  const db = await getDb();
  return db
    .prepare(
      `SELECT grievance_id, department_id, category_id, sensitive, identity_hiding,
              citizen_user_id, assigned_to_user_id, status
       FROM grievances WHERE grievance_id = ?`
    )
    .get<{
      grievance_id: string;
      department_id: string;
      category_id: string;
      sensitive: number;
      identity_hiding: number;
      citizen_user_id: string | null;
      assigned_to_user_id: string | null;
      status: string;
    }>(grievanceId);
}

async function canStaffAccessGrievance(session: SessionContext, grievanceId: string, grv: {
  department_id: string;
  category_id: string;
  sensitive: number;
  citizen_user_id: string | null;
  assigned_to_user_id: string | null;
}): Promise<boolean> {
  if (!session.isAuthenticated || !session.userId) return false;
  if (session.role === "CITIZEN") {
    return grv.citizen_user_id === session.userId;
  }
  if (session.role === "DEPT_STAFF") {
    if (grv.assigned_to_user_id === session.userId) return true;
    const db = await getDb();
    const task = await db
      .prepare(
        "SELECT task_id FROM staff_tasks WHERE grievance_id = ? AND assigned_user_id = ? LIMIT 1"
      )
      .get<{ task_id: string }>(grievanceId, session.userId);
    if (task) return true;
    const depts = getEffectiveDeptScope(session);
    return depts.includes(grv.department_id);
  }
  return canAccessGrievance(session, {
    department_id: grv.department_id,
    category_id: grv.category_id,
    sensitive: Boolean(grv.sensitive),
    citizen_user_id: grv.citizen_user_id,
  });
}

function mapPhotoRow(r: Record<string, unknown>, grievanceId: string): WorkPhotoRecordDTO {
  const photoId = String(r.photo_id);
  return {
    photo_id: photoId,
    grievance_id: String(r.grievance_id),
    category: String(r.category) as WorkPhotoCategory,
    original_name: String(r.original_name),
    mime_type: String(r.mime_type),
    size_bytes: Number(r.size_bytes ?? 0),
    description: String(r.description ?? ""),
    uploaded_by_user_id: String(r.uploaded_by_user_id ?? ""),
    uploaded_by_role: String(r.uploaded_by_role ?? ""),
    uploaded_at: String(r.uploaded_at ?? ""),
    verification_status: String(r.verification_status ?? "PENDING") as WorkPhotoVerificationStatus,
    verified_by_officer_id: r.verified_by_officer_id ? String(r.verified_by_officer_id) : null,
    verified_by_name: r.verified_by_name ? String(r.verified_by_name) : null,
    verified_at: r.verified_at ? String(r.verified_at) : null,
    verification_note: r.verification_note ? String(r.verification_note) : null,
    url: `/api/grievances/${encodeURIComponent(grievanceId)}/work-photos/${encodeURIComponent(photoId)}/image`,
  };
}

export async function listWorkPhotos(session: SessionContext, grievanceId: string) {
  await ensureWorkPhotosTable();
  if (!session.isAuthenticated || !session.userId) {
    return { ok: false as const, httpStatus: 401 as const, error: "Authentication required." };
  }

  const grv = await getGrievanceScopeRow(grievanceId);
  if (!grv) {
    return { ok: false as const, httpStatus: 404 as const, error: "Grievance not found." };
  }

  const allowed = await canStaffAccessGrievance(session, grievanceId, grv);
  if (!allowed) {
    return { ok: false as const, httpStatus: 403 as const, error: "Forbidden: access denied." };
  }

  const db = await getDb();
  const rows = await db
    .prepare("SELECT * FROM work_photos WHERE grievance_id = ? ORDER BY uploaded_at ASC")
    .all<Record<string, unknown>>(grievanceId);

  const photos = rows.map((r) => mapPhotoRow(r, grievanceId));
  const afterPhotos = photos.filter((p) => p.category === "AFTER");
  const hasApprovedAfter = afterPhotos.some((p) => p.verification_status === "APPROVED");

  return {
    ok: true as const,
    photos,
    summary: {
      beforeCount: photos.filter((p) => p.category === "BEFORE").length,
      progressCount: photos.filter((p) => p.category === "PROGRESS").length,
      afterCount: afterPhotos.length,
      hasApprovedAfter,
      latestVerificationStatus: afterPhotos[afterPhotos.length - 1]?.verification_status ?? null,
      latestVerificationNote: afterPhotos[afterPhotos.length - 1]?.verification_note ?? null,
      latestVerifiedAt: afterPhotos[afterPhotos.length - 1]?.verified_at ?? null,
      latestVerifiedBy: afterPhotos[afterPhotos.length - 1]?.verified_by_name ?? null,
    },
  };
}

export async function uploadWorkPhotos(
  session: SessionContext,
  grievanceId: string,
  input: {
    category: WorkPhotoCategory;
    description: string;
    files: File[];
  }
) {
  await ensureWorkPhotosTable();
  if (!session.isAuthenticated || !session.userId) {
    return { ok: false as const, httpStatus: 401 as const, error: "Authentication required." };
  }

  const grv = await getGrievanceScopeRow(grievanceId);
  if (!grv) {
    return { ok: false as const, httpStatus: 404 as const, error: "Grievance not found." };
  }

  // Strict RBAC by role & photo category
  if (session.role === "CITIZEN") {
    if (grv.citizen_user_id !== session.userId) {
      return {
        ok: false as const,
        httpStatus: 403 as const,
        error: "Forbidden: citizens can only upload photos for their own complaints.",
      };
    }
    if (input.category !== "BEFORE") {
      return {
        ok: false as const,
        httpStatus: 403 as const,
        error: "Forbidden: citizens can only upload BEFORE-work photographs.",
      };
    }
  } else if (session.role === "DEPT_STAFF") {
    const db = await getDb();
    const assignedTask = await db
      .prepare(
        "SELECT task_id FROM staff_tasks WHERE grievance_id = ? AND assigned_user_id = ? LIMIT 1"
      )
      .get<{ task_id: string }>(grievanceId, session.userId);
    if (grv.assigned_to_user_id !== session.userId && !assignedTask) {
      return {
        ok: false as const,
        httpStatus: 403 as const,
        error: "Forbidden: staff can only upload photos for grievances assigned to them.",
      };
    }
    if (input.category === "BEFORE") {
      return {
        ok: false as const,
        httpStatus: 403 as const,
        error: "Staff can upload PROGRESS (site inspection) or AFTER-work photographs.",
      };
    }
  } else {
    const ok = canAccessGrievance(session, {
      department_id: grv.department_id,
      category_id: grv.category_id,
      sensitive: Boolean(grv.sensitive),
      citizen_user_id: grv.citizen_user_id,
    });
    if (!ok) {
      return {
        ok: false as const,
        httpStatus: 403 as const,
        error: "Forbidden: outside your authorized jurisdiction.",
      };
    }
  }

  if (!input.files || input.files.length === 0) {
    return { ok: false as const, httpStatus: 400 as const, error: "Please select at least one image." };
  }
  if (input.files.length > MAX_BATCH_PHOTOS) {
    return {
      ok: false as const,
      httpStatus: 400 as const,
      error: `Maximum ${MAX_BATCH_PHOTOS} photographs can be uploaded per batch.`,
    };
  }

  const prepared: Array<{
    photoId: string;
    storageKey: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    buffer: Buffer;
  }> = [];

  for (const file of input.files) {
    if (!file || file.size === 0) continue;
    if (file.size > MAX_PHOTO_BYTES) {
      return {
        ok: false as const,
        httpStatus: 400 as const,
        error: `Image "${file.name}" exceeds the 5 MB size limit.`,
      };
    }
    const ext = path.extname(file.name).toLowerCase();
    const mimeType = (file.type || "").toLowerCase();
    const buffer = Buffer.from(await file.arrayBuffer());
    if (!validateImageMagicBytes(ext, mimeType, buffer)) {
      return {
        ok: false as const,
        httpStatus: 400 as const,
        error: `Invalid or unsupported image "${file.name}". Only valid JPG, JPEG, PNG, and WEBP files are allowed.`,
      };
    }
    const photoId = `WPH-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const storageKey = `work-photos/${grievanceId}/${photoId}${ext}`;
    prepared.push({
      photoId,
      storageKey,
      originalName: file.name.replace(/[^\w.\- ]/g, "_").slice(0, 120),
      mimeType: mimeType || (ext === ".webp" ? "image/webp" : ext === ".png" ? "image/png" : "image/jpeg"),
      sizeBytes: file.size,
      buffer,
    });
  }

  if (prepared.length === 0) {
    return { ok: false as const, httpStatus: 400 as const, error: "No valid images provided." };
  }

  for (const item of prepared) {
    await uploadStorageObject(GRIEVANCE_UPLOADS_BUCKET, item.storageKey, item.buffer, item.mimeType);
  }

  const db = await getDb();
  const nowIso = new Date().toISOString();
  const desc = input.description.trim().slice(0, 600);
  const initialStatus: WorkPhotoVerificationStatus =
    input.category === "BEFORE" ? "APPROVED" : "PENDING";

  await db.transaction(async (tx) => {
    for (const item of prepared) {
      await tx
        .prepare(
          `INSERT INTO work_photos (
            photo_id, grievance_id, category, storage_key, original_name, mime_type, size_bytes,
            description, uploaded_by_user_id, uploaded_by_role, uploaded_at, verification_status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          item.photoId,
          grievanceId,
          input.category,
          item.storageKey,
          item.originalName,
          item.mimeType,
          item.sizeBytes,
          desc,
          session.userId!,
          session.role,
          nowIso,
          initialStatus
        );
    }

    await tx
      .prepare(
        `INSERT INTO audit_events (
          event_id, grievance_id, actor_type, actor_role, actor_name,
          model_name, confidence, action, explanation, evidence_json,
          policy_rationale, created_at
        ) VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?)`
      )
      .run(
        `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        grievanceId,
        session.role === "CITIZEN" ? "CITIZEN" : "STAFF",
        session.role,
        session.actorName,
        "WORK_PHOTO_UPLOADED",
        `Uploaded ${prepared.length} ${input.category} work photograph(s)${desc ? `: ${desc}` : "."}`,
        JSON.stringify(prepared.map((p) => p.photoId)),
        "Work documentation evidence recorded.",
        nowIso
      );
  });

  return listWorkPhotos(session, grievanceId);
}

export async function verifyWorkPhotos(
  session: SessionContext,
  grievanceId: string,
  input: {
    action: "APPROVE" | "REJECT" | "REQUEST_MORE_PHOTOS";
    photoId?: string;
    note?: string;
  }
) {
  await ensureWorkPhotosTable();
  if (!session.isAuthenticated || !session.userId) {
    return { ok: false as const, httpStatus: 401 as const, error: "Authentication required." };
  }
  if (
    session.role !== "DEPT_OFFICER" &&
    session.role !== "CATEGORY_OFFICER" &&
    session.role !== "ADMIN"
  ) {
    return {
      ok: false as const,
      httpStatus: 403 as const,
      error: "Forbidden: only authorized officers can verify work completion evidence.",
    };
  }

  const grv = await getGrievanceScopeRow(grievanceId);
  if (!grv) {
    return { ok: false as const, httpStatus: 404 as const, error: "Grievance not found." };
  }

  const allowed = canAccessGrievance(session, {
    department_id: grv.department_id,
    category_id: grv.category_id,
    sensitive: Boolean(grv.sensitive),
    citizen_user_id: grv.citizen_user_id,
  });
  if (!allowed) {
    return {
      ok: false as const,
      httpStatus: 403 as const,
      error: "Forbidden: outside your authorized jurisdiction.",
    };
  }

  const note = (input.note || "").trim();
  if ((input.action === "REJECT" || input.action === "REQUEST_MORE_PHOTOS") && !note) {
    return {
      ok: false as const,
      httpStatus: 400 as const,
      error: "Please provide a reason or instructions when rejecting or requesting more photos.",
    };
  }

  const db = await getDb();
  const targetStatus: WorkPhotoVerificationStatus =
    input.action === "APPROVE"
      ? "APPROVED"
      : input.action === "REJECT"
        ? "REJECTED"
        : "MORE_PHOTOS_REQUESTED";

  const nowIso = new Date().toISOString();

  await db.transaction(async (tx) => {
    if (input.photoId) {
      await tx
        .prepare(
          `UPDATE work_photos
           SET verification_status = ?, verified_by_officer_id = ?, verified_by_name = ?,
               verified_at = ?, verification_note = ?
           WHERE grievance_id = ? AND photo_id = ?`
        )
        .run(
          targetStatus,
          session.userId!,
          session.actorName,
          nowIso,
          note || null,
          grievanceId,
          input.photoId
        );
    } else {
      await tx
        .prepare(
          `UPDATE work_photos
           SET verification_status = ?, verified_by_officer_id = ?, verified_by_name = ?,
               verified_at = ?, verification_note = ?
           WHERE grievance_id = ? AND category IN ('PROGRESS', 'AFTER')`
        )
        .run(
          targetStatus,
          session.userId!,
          session.actorName,
          nowIso,
          note || null,
          grievanceId
        );
    }

    const auditAction =
      input.action === "APPROVE"
        ? "WORK_EVIDENCE_APPROVED"
        : input.action === "REJECT"
          ? "WORK_EVIDENCE_REJECTED"
          : "WORK_MORE_PHOTOS_REQUESTED";

    await tx
      .prepare(
        `INSERT INTO audit_events (
          event_id, grievance_id, actor_type, actor_role, actor_name,
          model_name, confidence, action, explanation, evidence_json,
          policy_rationale, created_at
        ) VALUES (?, ?, 'STAFF', ?, ?, NULL, NULL, ?, ?, ?, ?, ?)`
      )
      .run(
        `EVT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        grievanceId,
        session.role,
        session.actorName,
        auditAction,
        `${auditAction.replaceAll("_", " ")} by ${session.actorName}${note ? `: ${note}` : "."}`,
        JSON.stringify(input.photoId ? [input.photoId] : []),
        "Officer verification of work documentation evidence.",
        nowIso
      );
  });

  return listWorkPhotos(session, grievanceId);
}

export async function getWorkPhotoBinary(
  session: SessionContext,
  grievanceId: string,
  photoId: string
) {
  await ensureWorkPhotosTable();
  if (!session.isAuthenticated || !session.userId) {
    return { ok: false as const, httpStatus: 401 as const, error: "Authentication required." };
  }

  const grv = await getGrievanceScopeRow(grievanceId);
  if (!grv) {
    return { ok: false as const, httpStatus: 404 as const, error: "Grievance not found." };
  }

  const allowed = await canStaffAccessGrievance(session, grievanceId, grv);
  if (!allowed) {
    return { ok: false as const, httpStatus: 403 as const, error: "Forbidden: access denied." };
  }

  const db = await getDb();
  const row = await db
    .prepare("SELECT storage_key, mime_type, original_name FROM work_photos WHERE grievance_id = ? AND photo_id = ?")
    .get<{ storage_key: string; mime_type: string; original_name: string }>(grievanceId, photoId);

  if (!row) {
    return { ok: false as const, httpStatus: 404 as const, error: "Work photo not found." };
  }

  const data = await downloadStorageObject(GRIEVANCE_UPLOADS_BUCKET, row.storage_key);
  if (!data) {
    return { ok: false as const, httpStatus: 404 as const, error: "Image object not found in storage." };
  }

  return {
    ok: true as const,
    buffer: data,
    mimeType: row.mime_type || "image/jpeg",
    originalName: row.original_name,
  };
}
