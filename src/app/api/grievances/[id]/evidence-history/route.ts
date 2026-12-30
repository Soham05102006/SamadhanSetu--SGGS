import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getGrievanceEvidenceHistory } from "@/lib/evidence-verification/verification-service";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionContext();
  const { id } = await context.params;
  const res = await getGrievanceEvidenceHistory(session, decodeURIComponent(id).trim().toUpperCase());
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
