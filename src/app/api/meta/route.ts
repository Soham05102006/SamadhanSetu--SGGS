import { NextResponse } from "next/server";
import { getSessionContext, listDemoAccounts } from "@/lib/auth";
import { getAllSupportedTalukas, getSupportedCities } from "@/lib/city-service";
import { listCategories, listDepartments } from "@/lib/grievance-service";

export async function GET() {
  const [session, departments, categories, accounts, supportedCities] = await Promise.all([
    getSessionContext(),
    listDepartments(),
    listCategories(),
    listDemoAccounts(),
    getSupportedCities(),
  ]);
  return NextResponse.json(
    {
      session,
      accounts,
      departments,
      categories,
      supportedCities,
      talukas: getAllSupportedTalukas(supportedCities),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
