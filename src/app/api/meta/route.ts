import { NextResponse } from "next/server";
import { getSessionContext, listDemoAccounts } from "@/lib/auth";
import { listCategories, listDepartments } from "@/lib/grievance-service";
import { SAMPLE_TALUKAS } from "@/lib/triage";

export async function GET() {
  const session = await getSessionContext();
  const departments = listDepartments();
  const categories = listCategories();
  const accounts = listDemoAccounts();
  return NextResponse.json(
    {
      session,
      accounts,
      departments,
      categories,
      talukas: SAMPLE_TALUKAS,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
