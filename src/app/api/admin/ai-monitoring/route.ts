import { NextResponse } from "next/server";
import { getAiMonitoringData } from "@/lib/analytics-ai-service";
import { getSessionContext } from "@/lib/auth";

export async function GET() {
  const session = await getSessionContext();
  const res = getAiMonitoringData(session);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
