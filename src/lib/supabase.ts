import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const GRIEVANCE_UPLOADS_BUCKET = "grievance-uploads";
export const EMAIL_ATTACHMENTS_BUCKET = "email-attachments";

const globalForSupabase = globalThis as typeof globalThis & {
  __samadhanSupabaseAdmin?: SupabaseClient | null;
};

export function getSupabaseAdmin(): SupabaseClient | null {
  if (globalForSupabase.__samadhanSupabaseAdmin !== undefined) {
    return globalForSupabase.__samadhanSupabaseAdmin;
  }

  const url = process.env.SUPABASE_URL?.trim() || process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !serviceKey) {
    globalForSupabase.__samadhanSupabaseAdmin = null;
    return null;
  }

  const client = createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  globalForSupabase.__samadhanSupabaseAdmin = client;
  return client;
}

export async function uploadStorageObject(
  bucket: string,
  objectKey: string,
  data: Buffer | Uint8Array,
  contentType: string
): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    throw new Error("Supabase Storage is not configured (missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY).");
  }
  const cleanKey = objectKey.replace(/^\/+/, "");
  const { error } = await supabase.storage.from(bucket).upload(cleanKey, data, {
    contentType: contentType || "application/octet-stream",
    upsert: true,
  });
  if (error) {
    throw new Error(`Supabase Storage upload failed (${bucket}/${cleanKey}): ${error.message}`);
  }
}

export async function downloadStorageObject(
  bucket: string,
  objectKey: string
): Promise<Buffer | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const cleanKey = objectKey.replace(/^\/+/, "");
  const { data, error } = await supabase.storage.from(bucket).download(cleanKey);
  if (error || !data) {
    return null;
  }
  const ab = await data.arrayBuffer();
  return Buffer.from(ab);
}

export async function deleteStorageObject(bucket: string, objectKey: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const cleanKey = objectKey.replace(/^\/+/, "");
  await supabase.storage.from(bucket).remove([cleanKey]);
}
