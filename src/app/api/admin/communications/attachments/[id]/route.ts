import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { EMAIL_ATTACHMENTS_DIR, getDb } from "@/lib/db";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionContext();
  if (session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden: Admin role required." }, { status: 403 });
  }

  const { id } = await context.params;
  const db = getDb();
  const att = db
    .prepare("SELECT * FROM email_attachments WHERE attachment_id = ?")
    .get(id) as
    | {
        attachment_id: string;
        filename: string;
        content_type: string;
        is_inline: number;
        storage_path: string;
      }
    | undefined;

  if (!att) {
    return NextResponse.json({ error: "Attachment not found." }, { status: 404 });
  }

  const resolved = path.resolve(att.storage_path);
  const baseDir = path.resolve(EMAIL_ATTACHMENTS_DIR);
  if (!resolved.startsWith(baseDir) || !fs.existsSync(resolved)) {
    return NextResponse.json({ error: "Attachment file unavailable." }, { status: 404 });
  }

  const bytes = fs.readFileSync(resolved);
  const safeFilename = att.filename.replace(/["\r\n]/g, "_");
  const isSafeInlineImage =
    att.is_inline === 1 && /^image\/(png|jpeg|jpg|gif|webp)$/i.test(att.content_type);

  return new NextResponse(bytes, {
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
