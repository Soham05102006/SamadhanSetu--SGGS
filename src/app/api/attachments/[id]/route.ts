import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { canAccessGrievance, getSessionContext } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getSessionContext();
  const db = getDb();
  const row = db
    .prepare(
      `SELECT a.*, g.department_id, g.category_id, g.sensitive
       FROM attachments a
       JOIN grievances g ON a.grievance_id = g.grievance_id
       WHERE a.attachment_id = ?`
    )
    .get(id) as Record<string, unknown> | undefined;

  if (!row) {
    return NextResponse.json({ error: "Attachment not found" }, { status: 404 });
  }

  if (
    !canAccessGrievance(session, {
      department_id: String(row.department_id),
      category_id: String(row.category_id),
      sensitive: Boolean(row.sensitive),
    })
  ) {
    return NextResponse.json({ error: "Forbidden for your role/scope" }, { status: 403 });
  }

  const fullPath = path.join(process.cwd(), String(row.storage_path));
  if (!fs.existsSync(fullPath)) {
    return NextResponse.json({ error: "File missing on disk" }, { status: 404 });
  }

  const data = fs.readFileSync(fullPath);
  return new NextResponse(data, {
    headers: {
      "Content-Type": String(row.mime_type || "application/octet-stream"),
      "Content-Disposition": `inline; filename="${String(row.original_name)}"`,
    },
  });
}
