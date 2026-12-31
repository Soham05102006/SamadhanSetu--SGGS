import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { listCitizenGrievances } from "@/lib/grievance-service";

export async function GET(req: Request) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json(
      { error: "Authentication required to access your grievances." },
      { status: 401 }
    );
  }
  const { searchParams } = new URL(req.url);
  const result = await listCitizenGrievances(session, {
    status: searchParams.get("status") ?? undefined,
    page: Number(searchParams.get("page") ?? 1),
    pageSize: Number(searchParams.get("pageSize") ?? 10),
  });
  return NextResponse.json(result);
}

