import { NextResponse } from "next/server";
import { approveControlledModelUpdate } from "@/lib/ai-decision-service";
import { getAiMonitoringData } from "@/lib/analytics-ai-service";
import { getSessionContext } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { invalidateAllOperationalCaches } from "@/lib/server-cache";

export async function GET() {
  const session = await getSessionContext();
  const res = await getAiMonitoringData(session);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  const body = (await req.json().catch(() => ({}))) as { notes?: string };
  const res = await approveControlledModelUpdate(session, body.notes);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  invalidateAllOperationalCaches();
  return NextResponse.json(res, { status: 201 });
}

export async function PATCH(req: Request) {
  const session = await getSessionContext();
  if (session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden: explicit Admin role required." }, { status: 403 });
  }
  const body = (await req.json().catch(() => ({}))) as {
    exampleId?: string;
    reviewStatus?: "approved" | "rejected";
  };
  if (!body.exampleId?.trim() || (body.reviewStatus !== "approved" && body.reviewStatus !== "rejected")) {
    return NextResponse.json({ error: "exampleId and valid reviewStatus are required." }, { status: 400 });
  }
  const db = await getDb();
  await db
    .prepare(
      "UPDATE interviewer_learning_examples SET review_status = ?, reviewed_by = ?, updated_at = ? WHERE example_id = ?"
    )
    .run(body.reviewStatus, session.actorName, new Date().toISOString(), body.exampleId.trim());
  invalidateAllOperationalCaches();
  return NextResponse.json({ ok: true });
}
