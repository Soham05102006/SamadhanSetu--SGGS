import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getDb, UPLOADS_DIR, type DbClient } from "@/lib/db";
import { recordSystemAuditEvent } from "@/lib/grievance-service";
import {
  deleteStorageObject,
  downloadStorageObject,
  getSupabaseAdmin,
  GRIEVANCE_UPLOADS_BUCKET,
  uploadStorageObject,
} from "@/lib/supabase";
import type { SessionContext } from "@/lib/types";

export const INTERVIEWER_AVATAR_SETTING_KEY = "interviewer_avatar_config";
export const AVATAR_REQUIRED_MESSAGE =
  "AI Interviewer Avatar Image Required — Please Upload the Girl Avatar Image.";

const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB
const MIN_AVATAR_BYTES = 256;
const MIN_DIMENSION = 128;
const MAX_DIMENSION = 4096;

const ALLOWED_MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

export interface InterviewerAvatarConfig {
  storageKey: string;
  mimeType: string;
  fileSizeBytes: number;
  width: number;
  height: number;
  sha256: string;
  version: string;
  updatedBy: string;
  updatedAt: string;
}

export interface InterviewerAvatarStatus {
  configured: boolean;
  valid: boolean;
  avatarUrl: string | null;
  mimeType: string | null;
  fileSizeBytes: number | null;
  width: number | null;
  height: number | null;
  updatedAt: string | null;
  error: string | null;
}

export function detectImageSignatureAndDimensions(
  buf: Buffer
): { mimeType: string; width: number; height: number } | null {
  if (buf.length < 24) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A, IHDR width@16..19, height@20..23
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    return { mimeType: "image/png", width, height };
  }

  // JPEG: FF D8 FF ... SOF0/SOF2 marker (FF C0..C3)
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    let offset = 2;
    while (offset + 9 < buf.length) {
      if (buf[offset] !== 0xff) break;
      const marker = buf[offset + 1];
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2 || marker === 0xc3) {
        const height = buf.readUInt16BE(offset + 5);
        const width = buf.readUInt16BE(offset + 7);
        return { mimeType: "image/jpeg", width, height };
      }
      if (marker === 0xd9 || marker === 0xda) break;
      const segLen = buf.readUInt16BE(offset + 2);
      if (segLen < 2) break;
      offset += 2 + segLen;
    }
    return null;
  }

  // WebP: RIFF....WEBP
  if (
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP"
  ) {
    const chunk = buf.toString("ascii", 12, 16);
    if (chunk === "VP8 " && buf.length >= 30) {
      const width = buf.readUInt16LE(26) & 0x3fff;
      const height = buf.readUInt16LE(28) & 0x3fff;
      return { mimeType: "image/webp", width, height };
    }
    if (chunk === "VP8L" && buf.length >= 25) {
      const bits = buf.readUInt32LE(21);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      return { mimeType: "image/webp", width, height };
    }
    if (chunk === "VP8X" && buf.length >= 30) {
      const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      return { mimeType: "image/webp", width, height };
    }
  }

  return null;
}

export function validateAvatarBuffer(
  buf: Buffer,
  declaredMime?: string
):
  | { ok: true; mimeType: string; width: number; height: number }
  | { ok: false; error: string } {
  if (buf.length < MIN_AVATAR_BYTES) {
    return { ok: false, error: "Avatar image file is too small or empty." };
  }
  if (buf.length > MAX_AVATAR_BYTES) {
    return { ok: false, error: "Avatar image exceeds maximum allowed size of 5 MB." };
  }
  const detected = detectImageSignatureAndDimensions(buf);
  if (!detected || !ALLOWED_MIME_EXT[detected.mimeType]) {
    return {
      ok: false,
      error: "Unsupported or invalid image file. Only valid PNG, JPG, JPEG, and WebP images are allowed.",
    };
  }
  if (declaredMime) {
    const norm = declaredMime.toLowerCase().replace("image/jpg", "image/jpeg");
    if (ALLOWED_MIME_EXT[norm] && norm !== detected.mimeType) {
      return {
        ok: false,
        error: "File content does not match declared image type.",
      };
    }
  }
  if (
    detected.width < MIN_DIMENSION ||
    detected.height < MIN_DIMENSION ||
    detected.width > MAX_DIMENSION ||
    detected.height > MAX_DIMENSION
  ) {
    return {
      ok: false,
      error: `Avatar image dimensions (${detected.width}x${detected.height}) must be between ${MIN_DIMENSION}x${MIN_DIMENSION} and ${MAX_DIMENSION}x${MAX_DIMENSION}.`,
    };
  }
  return { ok: true, ...detected };
}

function safeLocalAvatarPath(storageKey: string): string {
  const safeName = path.basename(storageKey);
  const dir = path.join(UPLOADS_DIR, "interviewer-avatar");
  return path.join(dir, safeName);
}

async function readAvatarBytes(storageKey: string): Promise<Buffer | null> {
  if (getSupabaseAdmin()) {
    const remote = await downloadStorageObject(GRIEVANCE_UPLOADS_BUCKET, storageKey);
    if (remote) return remote;
  }
  const localPath = safeLocalAvatarPath(storageKey);
  if (fs.existsSync(localPath)) {
    return fs.readFileSync(localPath);
  }
  return null;
}

export async function getInterviewerAvatarConfig(
  dbOverride?: DbClient
): Promise<InterviewerAvatarConfig | null> {
  const db = dbOverride ?? (await getDb());
  const row = await db
    .prepare("SELECT setting_value FROM system_settings WHERE setting_key = ? LIMIT 1")
    .get<{ setting_value: string }>(INTERVIEWER_AVATAR_SETTING_KEY)
    .catch(() => undefined);

  if (!row?.setting_value) return null;
  try {
    const parsed = JSON.parse(row.setting_value) as InterviewerAvatarConfig;
    if (!parsed.storageKey || !parsed.mimeType) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function getInterviewerAvatarStatus(
  dbOverride?: DbClient
): Promise<InterviewerAvatarStatus> {
  const cfg = await getInterviewerAvatarConfig(dbOverride);
  if (!cfg) {
    return {
      configured: false,
      valid: false,
      avatarUrl: null,
      mimeType: null,
      fileSizeBytes: null,
      width: null,
      height: null,
      updatedAt: null,
      error: AVATAR_REQUIRED_MESSAGE,
    };
  }

  const bytes = await readAvatarBytes(cfg.storageKey);
  if (!bytes) {
    return {
      configured: true,
      valid: false,
      avatarUrl: null,
      mimeType: cfg.mimeType,
      fileSizeBytes: cfg.fileSizeBytes,
      width: cfg.width,
      height: cfg.height,
      updatedAt: cfg.updatedAt,
      error: "Configured avatar image is inaccessible in storage. Please re-upload the female avatar image.",
    };
  }

  return {
    configured: true,
    valid: true,
    avatarUrl: `/api/interviewer/avatar?image=1&v=${encodeURIComponent(cfg.version)}`,
    mimeType: cfg.mimeType,
    fileSizeBytes: cfg.fileSizeBytes,
    width: cfg.width,
    height: cfg.height,
    updatedAt: cfg.updatedAt,
    error: null,
  };
}

export async function readInterviewerAvatarFile(dbOverride?: DbClient): Promise<{
  ok: true;
  bytes: Buffer;
  mimeType: string;
} | {
  ok: false;
  status: number;
  error: string;
}> {
  const cfg = await getInterviewerAvatarConfig(dbOverride);
  if (!cfg) {
    return { ok: false, status: 404, error: AVATAR_REQUIRED_MESSAGE };
  }
  const bytes = await readAvatarBytes(cfg.storageKey);
  if (!bytes) {
    return { ok: false, status: 404, error: "Avatar image file not found in storage." };
  }
  return { ok: true, bytes, mimeType: cfg.mimeType };
}

export async function saveInterviewerAvatar(
  session: SessionContext,
  file: { buffer: Buffer; mimeType?: string; originalName?: string },
  dbOverride?: DbClient
): Promise<
  | { ok: true; status: InterviewerAvatarStatus }
  | { ok: false; httpStatus: number; error: string }
> {
  if (!session.isAuthenticated) {
    return { ok: false, httpStatus: 401, error: "Unauthorized: authentication required." };
  }
  if (session.role !== "ADMIN") {
    return {
      ok: false,
      httpStatus: 403,
      error: "Forbidden: ADMIN role required to upload or replace the Virtual Interviewer avatar.",
    };
  }

  const check = validateAvatarBuffer(file.buffer, file.mimeType);
  if (!check.ok) {
    return { ok: false, httpStatus: 400, error: check.error };
  }

  const ext = ALLOWED_MIME_EXT[check.mimeType];
  const version = crypto.randomUUID().slice(0, 12);
  const storageKey = `interviewer-avatar/avatar-${version}.${ext}`;
  const sha256 = crypto.createHash("sha256").update(file.buffer).digest("hex");
  const nowIso = new Date().toISOString();

  // Persist to local disk (safe canonical directory) AND Supabase Storage when configured
  const localPath = safeLocalAvatarPath(storageKey);
  fs.mkdirSync(path.dirname(localPath), { recursive: true });
  fs.writeFileSync(localPath, file.buffer);

  if (getSupabaseAdmin()) {
    await uploadStorageObject(
      GRIEVANCE_UPLOADS_BUCKET,
      storageKey,
      file.buffer,
      check.mimeType
    );
  }

  const db = dbOverride ?? (await getDb());
  const prevCfg = await getInterviewerAvatarConfig(db);

  const nextCfg: InterviewerAvatarConfig = {
    storageKey,
    mimeType: check.mimeType,
    fileSizeBytes: file.buffer.length,
    width: check.width,
    height: check.height,
    sha256,
    version,
    updatedBy: session.userId ?? session.actorName,
    updatedAt: nowIso,
  };

  await db.run(
    `INSERT INTO system_settings (setting_key, setting_value, category, description, updated_by, updated_at)
     VALUES (?, ?, 'INTERVIEWER', 'Mandatory female avatar image for AI Virtual Grievance Interviewer', ?, ?)
     ON CONFLICT (setting_key) DO UPDATE SET
       setting_value = EXCLUDED.setting_value,
       updated_by = EXCLUDED.updated_by,
       updated_at = EXCLUDED.updated_at`,
    INTERVIEWER_AVATAR_SETTING_KEY,
    JSON.stringify(nextCfg),
    nextCfg.updatedBy,
    nowIso
  );

  // Best-effort cleanup of old avatar object
  if (prevCfg && prevCfg.storageKey !== storageKey) {
    const oldLocal = safeLocalAvatarPath(prevCfg.storageKey);
    try {
      if (fs.existsSync(oldLocal)) fs.unlinkSync(oldLocal);
    } catch {
      // ignore
    }
    if (getSupabaseAdmin()) {
      await deleteStorageObject(GRIEVANCE_UPLOADS_BUCKET, prevCfg.storageKey).catch(() => {});
    }
  }

  try {
    await recordSystemAuditEvent({
      module: "AI_VIRTUAL_INTERVIEWER",
      targetId: INTERVIEWER_AVATAR_SETTING_KEY,
      session,
      action: prevCfg ? "INTERVIEWER_AVATAR_REPLACED" : "INTERVIEWER_AVATAR_UPLOADED",
      reason: `Updated Virtual Interviewer avatar (${check.mimeType}, ${check.width}x${check.height}, ${file.buffer.length} bytes)`,
    });
  } catch {
    // non-fatal if test schema omits system_audit_events
  }

  return {
    ok: true,
    status: {
      configured: true,
      valid: true,
      avatarUrl: `/api/interviewer/avatar?image=1&v=${encodeURIComponent(version)}`,
      mimeType: nextCfg.mimeType,
      fileSizeBytes: nextCfg.fileSizeBytes,
      width: nextCfg.width,
      height: nextCfg.height,
      updatedAt: nextCfg.updatedAt,
      error: null,
    },
  };
}

export async function resetInterviewerAvatar(
  session: SessionContext,
  dbClient?: DbClient
): Promise<{ ok: true }> {
  const db = dbClient ?? (await getDb());
  const prevCfg = await getInterviewerAvatarConfig(db);

  await db.run(
    "DELETE FROM system_settings WHERE setting_key = ?",
    INTERVIEWER_AVATAR_SETTING_KEY
  );

  if (prevCfg) {
    const oldLocal = safeLocalAvatarPath(prevCfg.storageKey);
    try {
      if (fs.existsSync(oldLocal)) fs.unlinkSync(oldLocal);
    } catch {
      // ignore
    }
    if (getSupabaseAdmin()) {
      await deleteStorageObject(GRIEVANCE_UPLOADS_BUCKET, prevCfg.storageKey).catch(() => {});
    }
  }

  try {
    await recordSystemAuditEvent({
      module: "AI_VIRTUAL_INTERVIEWER",
      targetId: INTERVIEWER_AVATAR_SETTING_KEY,
      session,
      action: "INTERVIEWER_AVATAR_RESET_TO_ANIMATED_2D",
      reason: "Switched Virtual Interviewer back to built-in 60fps animated 2D girl avatar",
    });
  } catch {
    // non-fatal
  }

  return { ok: true };
}
