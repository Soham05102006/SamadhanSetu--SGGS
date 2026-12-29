import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { runE6SyntheticEvaluation } from "@/lib/hotspots/e6-eval-suite";

export async function POST() {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden: ADMIN role required." }, { status: 403 });
  }

  const report = runE6SyntheticEvaluation();
  return NextResponse.json(report);
}
