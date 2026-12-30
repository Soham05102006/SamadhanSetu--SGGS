import fs from "node:fs";
import path from "node:path";
import { UPLOADS_DIR } from "@/lib/db";
import {
  deleteStorageObject,
  downloadStorageObject,
  GRIEVANCE_UPLOADS_BUCKET,
  uploadStorageObject,
} from "@/lib/supabase";

export type StorageProviderName = "local" | "supabase";

export interface StoredImageMetadata {
  provider: StorageProviderName;
  storageKey: string;
  storagePath: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export function getActiveStorageProvider(): StorageProviderName {
  const raw = (process.env.STORAGE_PROVIDER || "").trim().toLowerCase();
  if (raw === "local") return "local";
  if (raw === "supabase") return "supabase";
  // Default to supabase when credentials are configured, else local development disk
  const hasSupabase = Boolean(
    (process.env.SUPABASE_URL?.trim() || process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()) &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
  return hasSupabase ? "supabase" : "local";
}

function resolveLocalPath(key: string): string {
  const normalized = key.replace(/^\/+/, "").replace(/\.\./g, "_");
  return path.join(UPLOADS_DIR, normalized);
}

/**
 * Provider-agnostic image storage save operation.
 * Returns a stable storagePath that remains readable regardless of future provider changes.
 */
export async function saveEvidenceImage(params: {
  objectKey: string;
  buffer: Buffer;
  mimeType: string;
  bucket?: string;
}): Promise<StoredImageMetadata> {
  const provider = getActiveStorageProvider();
  const bucket = params.bucket || GRIEVANCE_UPLOADS_BUCKET;
  const cleanKey = params.objectKey.replace(/^\/+/, "");
  const uploadedAt = new Date().toISOString();

  if (provider === "supabase") {
    try {
      await uploadStorageObject(bucket, cleanKey, params.buffer, params.mimeType);
      return {
        provider: "supabase",
        storageKey: cleanKey,
        storagePath: `supabase://${bucket}/${cleanKey}`,
        mimeType: params.mimeType,
        sizeBytes: params.buffer.length,
        uploadedAt,
      };
    } catch {
      // Graceful fallback to local development storage so uploads are never lost
    }
  }

  const localPath = resolveLocalPath(cleanKey);
  fs.mkdirSync(path.dirname(localPath), { recursive: true });
  fs.writeFileSync(localPath, params.buffer);
  return {
    provider: "local",
    storageKey: cleanKey,
    storagePath: localPath,
    mimeType: params.mimeType,
    sizeBytes: params.buffer.length,
    uploadedAt,
  };
}

/**
 * Reads an image from either Supabase Storage or local disk transparently
 * using the persisted storage_path reference.
 */
export async function readEvidenceImage(
  storagePath: string | null | undefined,
  bucket = GRIEVANCE_UPLOADS_BUCKET
): Promise<Buffer | null> {
  if (!storagePath) return null;
  const supabasePrefix = `supabase://${bucket}/`;

  try {
    if (storagePath.startsWith(supabasePrefix)) {
      const objectKey = storagePath.slice(supabasePrefix.length);
      const data = await downloadStorageObject(bucket, objectKey);
      if (data) return data;
    } else if (!path.isAbsolute(storagePath)) {
      const data = await downloadStorageObject(bucket, storagePath);
      if (data) return data;
    }
  } catch {
    // Fall through to local disk
  }

  const candidates = path.isAbsolute(storagePath)
    ? [storagePath]
    : [path.join(process.cwd(), storagePath), resolveLocalPath(storagePath)];
  for (const fullPath of candidates) {
    if (fs.existsSync(fullPath)) {
      try {
        return fs.readFileSync(fullPath);
      } catch {
        return null;
      }
    }
  }
  return null;
}

/**
 * Deletes an image object from its backing provider cleanly.
 */
export async function deleteEvidenceImage(
  storagePath: string | null | undefined,
  bucket = GRIEVANCE_UPLOADS_BUCKET
): Promise<void> {
  if (!storagePath) return;
  const supabasePrefix = `supabase://${bucket}/`;
  if (storagePath.startsWith(supabasePrefix)) {
    const objectKey = storagePath.slice(supabasePrefix.length);
    await deleteStorageObject(bucket, objectKey);
    return;
  }
  if (path.isAbsolute(storagePath) && fs.existsSync(storagePath)) {
    fs.unlinkSync(storagePath);
  }
}
