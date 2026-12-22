import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getGrievanceDetail, rerunAgentsForGrievance } from "@/lib/grievance-service";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getSessionContext();
  if (session.isSupervisory && session.readOnly) {
    return NextResponse.json(
      { error: "Read-only Admin Supervisory Mode: cannot re-run agents in supervisory view." },
      { status: 403 }
    );
  }
  const res = await rerunAgentsForGrievance(session, id);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  const detail = await getGrievanceDetail(session, id);
  return NextResponse.json(detail);
}

