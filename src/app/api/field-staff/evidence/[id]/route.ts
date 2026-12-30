import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { canAccessGrievance, getEffectiveDeptScope, getSessionContext } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { downloadStorageObject, GRIEVANCE_UPLOADS_BUCKET } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const cleanId = decodeURIComponent(id).trim().toUpperCase();
  const session = await getSessionContext();

  if (!session.isAuthenticated || !session.userId || session.role === "CITIZEN") {
    return NextResponse.json(
      { error: "Forbidden: authorized staff or officer session required." },
      { status: 403 }
    );
  }

  const db = await getDb();
  const row = await db
    .prepare(
      `SELECT e.*, t.department_id AS task_department_id, t.assigned_user_id,
              g.department_id AS g_department_id, g.category_id, g.sensitive, g.citizen_user_id
       FROM staff_task_evidence e
       JOIN staff_tasks t ON t.task_id = e.task_id
       LEFT JOIN grievances g ON g.grievance_id = e.grievance_id
       WHERE e.evidence_id = ?`
    )
    .get<Record<string, unknown>>(cleanId);

  if (!row) {
    return NextResponse.json({ error: "Evidence record not found." }, { status: 404 });
  }

  if (session.role === "DEPT_STAFF") {
    if (String(row.assigned_user_id || "") !== session.userId) {
      return NextResponse.json({ error: "Forbidden: not your assigned task." }, { status: 403 });
    }
  } else if (session.role === "DEPT_OFFICER") {
    const depts = getEffectiveDeptScope(session);
    const deptId = String(row.task_department_id || row.g_department_id || "");
    if (depts.length > 0 && !depts.includes(deptId)) {
      return NextResponse.json({ error: "Forbidden: outside your department." }, { status: 403 });
    }
  } else if (session.role === "CATEGORY_OFFICER") {
    const ok = canAccessGrievance(session, {
      department_id: String(row.g_department_id || row.task_department_id || ""),
      category_id: String(row.category_id || ""),
      sensitive: Boolean(row.sensitive),
      citizen_user_id: row.citizen_user_id ? String(row.citizen_user_id) : null,
    });
    if (!ok) {
      return NextResponse.json({ error: "Forbidden: outside your category scope." }, { status: 403 });
    }
  }

  const rawStoragePath = String(row.storage_path || "");
  if (!rawStoragePath) {
    return NextResponse.json({ error: "No file attached to this evidence record." }, { status: 404 });
  }

  let data: Buffer | null = null;
  const supabasePrefix = `supabase://${GRIEVANCE_UPLOADS_BUCKET}/`;
  if (rawStoragePath.startsWith(supabasePrefix)) {
    const objectKey = rawStoragePath.slice(supabasePrefix.length);
    data = await downloadStorageObject(GRIEVANCE_UPLOADS_BUCKET, objectKey);
  } else if (!path.isAbsolute(rawStoragePath)) {
    data = await downloadStorageObject(GRIEVANCE_UPLOADS_BUCKET, rawStoragePath);
  }

  if (!data) {
    const candidates = path.isAbsolute(rawStoragePath)
      ? [rawStoragePath]
      : [path.join(process.cwd(), rawStoragePath)];
    for (const fullPath of candidates) {
      if (fs.existsSync(fullPath)) {
        data = fs.readFileSync(fullPath);
        break;
      }
    }
  }

  if (!data) {
    return NextResponse.json({ error: "Evidence file unavailable in storage." }, { status: 404 });
  }

  const safeName = String(row.file_name || cleanId).replace(/[^\w.\- ]/g, "_");
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": String(row.mime_type || "application/octet-stream"),
      "Content-Disposition": `inline; filename="${safeName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store, max-age=0",
    },
  });
}
