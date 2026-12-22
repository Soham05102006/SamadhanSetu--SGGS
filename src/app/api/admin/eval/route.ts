import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  getEvaluationFixtureMeta,
  getLastEvaluationReport,
  runSafeEvaluationSuite,
} from "@/lib/eval-runner";
import { invalidateCache } from "@/lib/server-cache";

export async function GET() {
  const session = await getSessionContext();
  if (session.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Forbidden: Admin role required to access AI Quality & Evaluation Center." },
      { status: 403 }
    );
  }

  return NextResponse.json({
    ok: true,
    meta: getEvaluationFixtureMeta(),
    report: getLastEvaluationReport(),
  });
}

export async function POST() {
  const session = await getSessionContext();
  if (session.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Forbidden: Admin role required to run synthetic evaluation." },
      { status: 403 }
    );
  }

  const report = await runSafeEvaluationSuite();
  invalidateCache(["admin:ai_monitoring"]);
  return NextResponse.json({
    ok: true,
    meta: getEvaluationFixtureMeta(),
    report,
  });
}
