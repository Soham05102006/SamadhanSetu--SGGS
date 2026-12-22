import { NextResponse } from "next/server";
import { getSessionContext, isStaffRole } from "@/lib/auth";
import { getQueueBadgeCounts } from "@/lib/grievance-service";

export async function GET() {
  const session = await getSessionContext();
  if (!isStaffRole(session.role)) {
    return NextResponse.json({ error: "Forbidden: staff or Admin role required." }, { status: 403 });
  }
  const counts = await getQueueBadgeCounts(session);
  return NextResponse.json({
    ok: true,
    ...counts,
  });
}
