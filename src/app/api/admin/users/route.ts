import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getCitizenOverviewStats, listCitizens } from "@/lib/user-management-service";

export async function GET(req: Request) {
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);
  const filter = searchParams.get("filter") ?? "ALL";
  const verificationStatus = searchParams.get("verificationStatus") ?? "ALL";
  const accountStatus = searchParams.get("accountStatus") ?? "ALL";
  const flaggedOnly = searchParams.get("flaggedOnly") === "true";
  const q = searchParams.get("q") ?? undefined;
  const page = Number(searchParams.get("page") ?? 1);
  const pageSize = Number(searchParams.get("pageSize") ?? 15);

  const statsRes = getCitizenOverviewStats(session);
  if (!statsRes.ok) {
    return NextResponse.json({ error: statsRes.error }, { status: statsRes.httpStatus });
  }

  const listRes = listCitizens(session, {
    filter,
    verificationStatus,
    accountStatus,
    flaggedOnly,
    q,
    page,
    pageSize,
  });
  if (!listRes.ok) {
    return NextResponse.json({ error: listRes.error }, { status: listRes.httpStatus });
  }

  return NextResponse.json({
    stats: statsRes.stats,
    recentVerifications: statsRes.recentVerifications,
    recentSuspensions: statsRes.recentSuspensions,
    ...listRes,
  });
}
