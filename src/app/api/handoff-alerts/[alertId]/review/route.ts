import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { reviewHandoffAlert } from "@/lib/task-dependency-service";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ alertId: string }> }
) {
  const { alertId } = await context.params;
  const session = await getSessionContext();
  if (session.isSupervisory && session.readOnly) {
    return NextResponse.json(
      { error: "Read-only Admin Supervisory Mode: return to Admin to review alerts." },
      { status: 403 }
    );
  }
  const body = (await req.json().catch(() => ({}))) as { remarks?: string; note?: string };
  const res = await reviewHandoffAlert(session, decodeURIComponent(alertId).trim(), {
    remarks: body.remarks ?? body.note ?? "",
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
