import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getAdminAnalytics } from "@/lib/grievance-service";

export async function GET() {
  const session = await getSessionContext();
  const res = getAdminAnalytics(session);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

