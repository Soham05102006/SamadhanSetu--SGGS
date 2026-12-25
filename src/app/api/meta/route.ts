import { NextResponse } from "next/server";
import { getSessionContext, listDemoAccounts } from "@/lib/auth";
import { getAllSupportedTalukas, getSupportedCities } from "@/lib/city-service";
import { listCategories, listDepartments } from "@/lib/grievance-service";

export async function GET() {
  const session = await getSessionContext();
  const isAdmin = Boolean(session.isAuthenticated && session.role === "ADMIN");
  const [departments, categories, accounts, supportedCities] = await Promise.all([
    listDepartments(),
    listCategories(),
    isAdmin ? listDemoAccounts() : Promise.resolve([]),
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
