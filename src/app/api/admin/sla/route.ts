import { NextResponse } from "next/server";
import { getAdminSlaOverview } from "@/lib/admin-service";
import { getSessionContext } from "@/lib/auth";

export async function GET() {
  const session = await getSessionContext();
  const res = getAdminSlaOverview(session);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

