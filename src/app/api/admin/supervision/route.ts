import { NextResponse } from "next/server";
import { getSupervisedOfficerDetail, listSupervisedOfficers } from "@/lib/admin-service";
import { getSessionContext } from "@/lib/auth";
import { recordSystemAuditEvent } from "@/lib/grievance-service";

export async function GET(req: Request) {
  const session = await getSessionContext();
  if (session.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Forbidden: explicit Admin role required." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const officerId = searchParams.get("officerId");

  if (officerId) {
    const detail = await getSupervisedOfficerDetail(session, officerId);
    if (!detail.ok) {
      return NextResponse.json({ error: detail.error }, { status: detail.httpStatus });
    }
    await recordSystemAuditEvent({
      module: "OFFICER_SUPERVISION",
      targetId: officerId,
      session,
      action: "SUPERVISORY_VIEW_OPENED",
      reason: `Admin opened read-only supervisory view for ${officerId}`,
      details: {
        targetOfficerRole: detail.officer.role,
        supervisoryMode: "READ_ONLY",
      },
    });
    return NextResponse.json(detail);
  }

  const q = searchParams.get("q") ?? undefined;
  const role = searchParams.get("role") ?? undefined;
  const status = searchParams.get("status") ?? undefined;
  const res = await listSupervisedOfficers(session, { q, role, status });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  if (session.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Forbidden: explicit Admin role required." },
      { status: 403 }
    );
  }
  const body = (await req.json()) as { action?: string; officerId?: string };
  if (body.action === "EXIT_SUPERVISORY_VIEW" && body.officerId) {
    await recordSystemAuditEvent({
      module: "OFFICER_SUPERVISION",
      targetId: body.officerId,
      session,
      action: "SUPERVISORY_VIEW_CLOSED",
      reason: `Admin exited supervisory view for ${body.officerId}`,
    });
  }
  return NextResponse.json({ ok: true });
}

