import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { canAccessGrievance, getSessionContext } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { downloadStorageObject, GRIEVANCE_UPLOADS_BUCKET } from "@/lib/supabase";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getSessionContext();
  const db = await getDb();
  const row = await db
    .prepare(
      `SELECT a.*, g.department_id, g.category_id, g.sensitive, g.citizen_user_id
       FROM attachments a
       JOIN grievances g ON a.grievance_id = g.grievance_id
       WHERE a.attachment_id = ?`
    )
    .get<Record<string, unknown>>(id);

  if (!row) {
    return NextResponse.json({ error: "Attachment not found" }, { status: 404 });
  }

  if (
    !canAccessGrievance(session, {
      department_id: String(row.department_id),
      category_id: String(row.category_id),
      sensitive: Boolean(row.sensitive),
      citizen_user_id: row.citizen_user_id ? String(row.citizen_user_id) : null,
    })
  ) {
    return NextResponse.json({ error: "Forbidden for your role/scope" }, { status: 403 });
  }

  const storagePath = String(row.storage_path || "");
  let data = await downloadStorageObject(GRIEVANCE_UPLOADS_BUCKET, storagePath);

  if (!data && storagePath) {
    const rootDir = path.resolve(process.cwd());
    const fullPath = path.resolve(rootDir, storagePath);
    if (fullPath.startsWith(rootDir + path.sep) && fs.existsSync(fullPath)) {
      data = fs.readFileSync(fullPath);
    }
  }

  if (!data) {
    return NextResponse.json({ error: "Attachment file unavailable" }, { status: 404 });
  }

  const safeName = String(row.original_name || "attachment").replace(/[^\w.\- ]/g, "_");
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": String(row.mime_type || "application/octet-stream"),
      "Content-Disposition": `attachment; filename="${safeName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store, max-age=0",
    },
  });
}
