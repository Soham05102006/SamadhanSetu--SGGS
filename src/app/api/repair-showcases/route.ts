import { NextResponse } from "next/server";
import { listRepairShowcases } from "@/lib/evidence-verification/showcase-service";

export const dynamic = "force-dynamic";

/** Public endpoint: returns ONLY explicitly published admin repair showcases. */
export async function GET() {
  const items = await listRepairShowcases({ publishedOnly: true });
  return NextResponse.json(
    {
      items: items.map((s) => ({
        showcase_id: s.showcase_id,
        title: s.title,
        description: s.description,
        department_name: s.department_name,
        category_name: s.category_name,
        locality: s.locality,
        published_at: s.published_at,
        gemini_summary: s.gemini_result?.comparison_summary ?? null,
        gemini_assessment: s.gemini_result?.assessment ?? null,
        gemini_model: s.gemini_result?.model_name ?? null,
        before_url: `/api/repair-showcases/${encodeURIComponent(s.showcase_id)}/image/before`,
        after_url: `/api/repair-showcases/${encodeURIComponent(s.showcase_id)}/image/after`,
      })),
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120",
      },
    }
  );
}
