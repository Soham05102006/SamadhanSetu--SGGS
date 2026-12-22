import { NextResponse } from "next/server";
import { getDepartmentOverview } from "@/lib/grievance-service";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const overview = await getDepartmentOverview(id.toUpperCase());
  if (!overview) {
    return NextResponse.json({ error: `Department ${id} not found` }, { status: 404 });
  }
  return NextResponse.json(overview);
}
