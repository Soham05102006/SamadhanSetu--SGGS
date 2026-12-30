import { NextResponse } from "next/server";
import { getActivePolicySnapshot } from "@/lib/policy-engine/policy-version-service";

export const dynamic = "force-dynamic";

export async function GET() {
  const snapshot = await getActivePolicySnapshot();
  if (!snapshot) {
    return NextResponse.json(
      { error: "No active policy snapshot available." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    {
      version: {
        version_id: snapshot.version.version_id,
        version_name: snapshot.version.version_name,
        activated_at: snapshot.version.activated_at,
        checksum: snapshot.version.checksum,
      },
      departments: snapshot.departments.map((d) => ({
        department_id: d.department_id,
        department_name: d.department_name,
        service_scope: d.service_scope,
      })),
      categories: snapshot.categories,
      fields: snapshot.fields,
      localRules: snapshot.localRules,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
