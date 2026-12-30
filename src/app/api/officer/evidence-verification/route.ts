import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { listOfficerVerificationQueue } from "@/lib/evidence-verification/verification-service";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status") || "ALL";
  const res = await listOfficerVerificationQueue(session, status);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
