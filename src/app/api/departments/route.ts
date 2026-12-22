import { NextResponse } from "next/server";
import { listDepartmentSummaries } from "@/lib/grievance-service";

export const dynamic = "force-dynamic";

export async function GET() {
  const summaries = await listDepartmentSummaries();
  return NextResponse.json({ summaries });
}
