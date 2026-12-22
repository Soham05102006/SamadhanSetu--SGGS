import { NextResponse } from "next/server";
import { getSessionContext, isStaffRole } from "@/lib/auth";
import { listIncidentClusters, reviewPossibleIncidentMatch } from "@/lib/grievance-service";

export async function GET(req: Request) {
  const session = await getSessionContext();
  if (!isStaffRole(session.role)) {
    return NextResponse.json(
      { error: "Staff role required to view incident clusters." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const groupingParam = searchParams.get("groupingFilter");
  const groupingFilter =
    groupingParam === "CONFIRMED_GROUPS" || groupingParam === "POSSIBLE_MATCHES"
      ? groupingParam
      : "ALL";

  const result = await listIncidentClusters(session, {
    groupingFilter,
    language: searchParams.get("language") ?? undefined,
    status: searchParams.get("status") ?? undefined,
    priority: searchParams.get("priority") ?? undefined,
    taluka: searchParams.get("taluka") ?? undefined,
    search: searchParams.get("search") ?? undefined,
    page: Number(searchParams.get("page") ?? 1),
    pageSize: Number(searchParams.get("pageSize") ?? 10),
  });

  return NextResponse.json(result);
}

export async function PATCH(req: Request) {
  const session = await getSessionContext();
  if (session.isSupervisory && session.readOnly) {
    return NextResponse.json(
      { error: "Read-only Admin Supervisory Mode: cannot modify incident matches." },
      { status: 403 }
    );
  }
  if (!isStaffRole(session.role)) {
    return NextResponse.json(
      { error: "Staff role required to review incident matches." },
      { status: 403 }
    );
  }

  const body = (await req.json()) as {
    candidateGrievanceId?: string;
    decision?: "CONFIRM" | "SEPARATE";
    note?: string;
  };

  if (!body.candidateGrievanceId || (body.decision !== "CONFIRM" && body.decision !== "SEPARATE")) {
    return NextResponse.json(
      { error: "candidateGrievanceId and decision ('CONFIRM' | 'SEPARATE') are required." },
      { status: 400 }
    );
  }

  const res = await reviewPossibleIncidentMatch(
    session,
    body.candidateGrievanceId,
    body.decision,
    body.note
  );
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

