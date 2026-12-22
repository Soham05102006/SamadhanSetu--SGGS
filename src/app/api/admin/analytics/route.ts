import { NextResponse } from "next/server";
import { getAdminAnalytics } from "@/lib/admin-service";
import { getSessionContext } from "@/lib/auth";

export async function GET(req: Request) {
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);
  const rawRange = searchParams.get("rangeMonths");
  const rangeMonths: number | "all" =
    rawRange === "all" ? "all" : rawRange === "6" ? 6 : 12;

  const res = await getAdminAnalytics(session, rangeMonths);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
