import crypto from "node:crypto";
import { getDb } from "@/lib/db";
import { readEvidenceImage, saveEvidenceImage } from "@/lib/storage/image-storage";
import { GRIEVANCE_UPLOADS_BUCKET } from "@/lib/supabase";
import type { GeminiComparisonResult } from "./gemini-comparison";

export interface RepairShowcaseRecord {
  showcase_id: string;
  title: string;
  description: string;
  department_name: string;
  category_name: string;
  locality: string;
  before_storage_path: string;
  before_mime: string;
  after_storage_path: string;
  after_mime: string;
  gemini_result: GeminiComparisonResult | null;
  is_published: boolean;
  permission_confirmed: boolean;
  created_by_user_id: string;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

interface RawShowcaseRow {
  showcase_id: string;
  title: string;
  description: string;
  department_name: string;
  category_name: string;
  locality: string;
  before_storage_path: string;
  before_mime: string;
  after_storage_path: string;
  after_mime: string;
  gemini_json: string | null;
  is_published: number | boolean;
  permission_confirmed: number | boolean;
  created_by_user_id: string;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

let ensurePromise: Promise<void> | null = null;

export async function ensureShowcaseTable(): Promise<void> {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      const db = await getDb();
      await db.exec(`
        CREATE TABLE IF NOT EXISTS repair_showcases (
          showcase_id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          description TEXT NOT NULL,
          department_name TEXT NOT NULL,
          category_name TEXT NOT NULL,
          locality TEXT NOT NULL,
          before_storage_path TEXT NOT NULL,
          before_mime TEXT NOT NULL,
          after_storage_path TEXT NOT NULL,
          after_mime TEXT NOT NULL,
          gemini_json TEXT,
          is_published INTEGER NOT NULL DEFAULT 0,
          permission_confirmed INTEGER NOT NULL DEFAULT 0,
          created_by_user_id TEXT NOT NULL,
          published_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_repair_showcases_pub
          ON repair_showcases (is_published, published_at DESC, created_at DESC);
      `);
    })().catch((err) => {
      ensurePromise = null;
      throw err;
    });
  }
  return ensurePromise;
}

function mapRow(row: RawShowcaseRow): RepairShowcaseRecord {
  let gemini: GeminiComparisonResult | null = null;
  if (row.gemini_json) {
    try {
      gemini = JSON.parse(row.gemini_json) as GeminiComparisonResult;
    } catch {
      gemini = null;
    }
  }
  return {
    showcase_id: row.showcase_id,
    title: row.title,
    description: row.description,
    department_name: row.department_name,
    category_name: row.category_name,
    locality: row.locality,
    before_storage_path: row.before_storage_path,
    before_mime: row.before_mime,
    after_storage_path: row.after_storage_path,
    after_mime: row.after_mime,
    gemini_result: gemini,
    is_published: Boolean(row.is_published),
    permission_confirmed: Boolean(row.permission_confirmed),
    created_by_user_id: row.created_by_user_id,
    published_at: row.published_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function listRepairShowcases(options: { publishedOnly: boolean }): Promise<RepairShowcaseRecord[]> {
  await ensureShowcaseTable();
  const db = await getDb();
  const rows = options.publishedOnly
    ? await db.all<RawShowcaseRow>(
        `SELECT * FROM repair_showcases WHERE is_published = 1 ORDER BY published_at DESC, created_at DESC LIMIT 12`
      )
    : await db.all<RawShowcaseRow>(
        `SELECT * FROM repair_showcases ORDER BY created_at DESC LIMIT 50`
      );
  return rows.map(mapRow);
}

export async function getRepairShowcaseById(id: string): Promise<RepairShowcaseRecord | null> {
  await ensureShowcaseTable();
  const db = await getDb();
  const row = await db.get<RawShowcaseRow>(
    `SELECT * FROM repair_showcases WHERE showcase_id = ?`,
    id
  );
  return row ? mapRow(row) : null;
}

export async function createRepairShowcase(params: {
  title: string;
  description: string;
  departmentName: string;
  categoryName: string;
  locality: string;
  beforeBuffer: Buffer;
  beforeMime: string;
  afterBuffer: Buffer;
  afterMime: string;
  permissionConfirmed: boolean;
  createdByUserId: string;
  geminiResult?: GeminiComparisonResult | null;
}): Promise<RepairShowcaseRecord> {
  await ensureShowcaseTable();
  const db = await getDb();
  const id = `SHW-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
  const now = new Date().toISOString();
  const beforeExt = params.beforeMime === "image/png" ? "png" : params.beforeMime === "image/webp" ? "webp" : "jpg";
  const afterExt = params.afterMime === "image/png" ? "png" : params.afterMime === "image/webp" ? "webp" : "jpg";

  const [beforeSaved, afterSaved] = await Promise.all([
    saveEvidenceImage({
      objectKey: `showcases/${id}/before.${beforeExt}`,
      buffer: params.beforeBuffer,
      mimeType: params.beforeMime,
      bucket: GRIEVANCE_UPLOADS_BUCKET,
    }),
    saveEvidenceImage({
      objectKey: `showcases/${id}/after.${afterExt}`,
      buffer: params.afterBuffer,
      mimeType: params.afterMime,
      bucket: GRIEVANCE_UPLOADS_BUCKET,
    }),
  ]);

  await db.run(
    `INSERT INTO repair_showcases (
      showcase_id, title, description, department_name, category_name, locality,
      before_storage_path, before_mime, after_storage_path, after_mime,
      gemini_json, is_published, permission_confirmed, created_by_user_id,
      published_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, NULL, ?, ?)`,
    id,
    params.title.trim(),
    params.description.trim(),
    params.departmentName.trim(),
    params.categoryName.trim(),
    params.locality.trim(),
    beforeSaved.storagePath,
    params.beforeMime,
    afterSaved.storagePath,
    params.afterMime,
    params.geminiResult ? JSON.stringify(params.geminiResult) : null,
    params.permissionConfirmed ? 1 : 0,
    params.createdByUserId,
    now,
    now
  );

  const created = await getRepairShowcaseById(id);
  if (!created) throw new Error("Failed to reload created showcase.");
  return created;
}

export async function updateRepairShowcase(
  id: string,
  patch: {
    isPublished?: boolean;
    permissionConfirmed?: boolean;
    geminiResult?: GeminiComparisonResult | null;
  }
): Promise<RepairShowcaseRecord | null> {
  await ensureShowcaseTable();
  const existing = await getRepairShowcaseById(id);
  if (!existing) return null;
  const db = await getDb();
  const now = new Date().toISOString();

  const nextPublished = patch.isPublished ?? existing.is_published;
  const nextPermission = patch.permissionConfirmed ?? existing.permission_confirmed;
  const nextPublishedAt = nextPublished ? existing.published_at || now : null;
  const nextGeminiJson =
    patch.geminiResult !== undefined
      ? patch.geminiResult
        ? JSON.stringify(patch.geminiResult)
        : null
      : existing.gemini_result
        ? JSON.stringify(existing.gemini_result)
        : null;

  await db.run(
    `UPDATE repair_showcases
     SET is_published = ?, permission_confirmed = ?, published_at = ?, gemini_json = ?, updated_at = ?
     WHERE showcase_id = ?`,
    nextPublished ? 1 : 0,
    nextPermission ? 1 : 0,
    nextPublishedAt,
    nextGeminiJson,
    now,
    id
  );
  return getRepairShowcaseById(id);
}

export async function deleteRepairShowcase(id: string): Promise<boolean> {
  await ensureShowcaseTable();
  const db = await getDb();
  const res = await db.run(`DELETE FROM repair_showcases WHERE showcase_id = ?`, id);
  return Number(res.changes ?? 0) > 0;
}

export async function readShowcaseImage(
  showcase: RepairShowcaseRecord,
  side: "before" | "after"
): Promise<{ buffer: Buffer; mime: string } | null> {
  const storagePath = side === "before" ? showcase.before_storage_path : showcase.after_storage_path;
  const mime = side === "before" ? showcase.before_mime : showcase.after_mime;
  const buffer = await readEvidenceImage(storagePath, GRIEVANCE_UPLOADS_BUCKET);
  if (!buffer) return null;
  return { buffer, mime };
}
