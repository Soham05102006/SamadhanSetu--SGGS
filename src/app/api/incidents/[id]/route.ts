import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getIncidentIntelligenceDetail } from "@/lib/incident-intelligence-service";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getSessionContext();
  const res = await getIncidentIntelligenceDetail(session, decodeURIComponent(id).trim().toUpperCase());
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res, { headers: { "Cache-Control": "no-store" } });
}
