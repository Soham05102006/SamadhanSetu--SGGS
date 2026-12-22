import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function GET() {
  const session = await getSessionContext();
  if (session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden: explicit Admin role required." }, { status: 403 });
  }

  const db = await getDb();
  const infoRequests = (await db
    .prepare(
      `SELECT ir.request_id, ir.grievance_id, ir.requested_by_role, ir.requested_by_name,
              ir.question, ir.citizen_response, ir.status, ir.created_at, ir.responded_at,
              g.department_id, g.subcategory, g.status as grievance_status, g.identity_hiding
       FROM info_requests ir
       JOIN grievances g ON ir.grievance_id = g.grievance_id
       ORDER BY CASE ir.status WHEN 'OPEN' THEN 0 ELSE 1 END, ir.created_at DESC
       LIMIT 100`
    )
    .all()) as Record<string, unknown>[];

  const citizenEscalations = (await db
    .prepare(
      `SELECT grievance_id, department_id, category_id, subcategory, status, priority,
              dispute_reason, reopen_count, submission_date, updated_at, identity_hiding
       FROM grievances
       WHERE status IN ('Disputed', 'Reopened') OR reopen_count > 0
       ORDER BY updated_at DESC
       LIMIT 100`
    )
    .all()) as Record<string, unknown>[];

  return NextResponse.json({
    ok: true,
    infoRequests,
    citizenEscalations,
  });
}
