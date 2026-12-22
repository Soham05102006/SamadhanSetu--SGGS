import { NextResponse } from "next/server";
import { approveControlledModelUpdate } from "@/lib/ai-decision-service";
import { getAiMonitoringData } from "@/lib/analytics-ai-service";
import { getSessionContext } from "@/lib/auth";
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
