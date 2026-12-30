import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { listSecurityEventsForAdmin } from "@/lib/security/security-audit";

export async function GET(req: Request) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (session.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Forbidden: ADMIN role required to access security events." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const limitRaw = Number(searchParams.get("limit") ?? 100);
  const limit = Number.isFinite(limitRaw) ? Math.min(250, Math.max(10, limitRaw)) : 100;

  const data = await listSecurityEventsForAdmin(limit);
  return NextResponse.json({ ok: true, ...data });
}
