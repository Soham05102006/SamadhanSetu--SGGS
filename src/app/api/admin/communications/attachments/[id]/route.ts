import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { EMAIL_ATTACHMENTS_DIR, getDb } from "@/lib/db";
import { downloadStorageObject, EMAIL_ATTACHMENTS_BUCKET } from "@/lib/supabase";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionContext();
  if (session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden: Admin role required." }, { status: 403 });
  }

  const { id } = await context.params;
  const db = await getDb();
  const att = await db
    .prepare("SELECT * FROM email_attachments WHERE attachment_id = ?")
    .get<{
      attachment_id: string;
      filename: string;
      content_type: string;
      is_inline: number;
      storage_path: string;
    }>(id);

  if (!att) {
    return NextResponse.json({ error: "Attachment not found." }, { status: 404 });
  }

  let bytes = await downloadStorageObject(EMAIL_ATTACHMENTS_BUCKET, att.storage_path);
  if (!bytes) {
    const resolved = path.resolve(att.storage_path);
    const baseDir = path.resolve(EMAIL_ATTACHMENTS_DIR);
    if (resolved.startsWith(baseDir) && fs.existsSync(resolved)) {
      bytes = fs.readFileSync(resolved);
    }
  }

  if (!bytes) {
    return NextResponse.json({ error: "Attachment file unavailable." }, { status: 404 });
  }

  const safeFilename = att.filename.replace(/["\r\n]/g, "_");
  const isSafeInlineImage =
    att.is_inline === 1 && /^image\/(png|jpeg|jpg|gif|webp)$/i.test(att.content_type);

  return new NextResponse(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": att.content_type || "application/octet-stream",
      "Content-Disposition": isSafeInlineImage
        ? `inline; filename="${safeFilename}"`
        : `attachment; filename="${safeFilename}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
