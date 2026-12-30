import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getRepairShowcaseById, readShowcaseImage } from "@/lib/evidence-verification/showcase-service";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string; side: string }> }
) {
  const { id, side } = await context.params;
  if (side !== "before" && side !== "after") {
    return NextResponse.json({ error: "Side must be 'before' or 'after'." }, { status: 400 });
  }
  const showcaseId = decodeURIComponent(id).trim().toUpperCase();
  const showcase = await getRepairShowcaseById(showcaseId);
  if (!showcase) {
    return NextResponse.json({ error: "Showcase not found." }, { status: 404 });
  }

  if (!showcase.is_published) {
    const session = await getSessionContext();
    if (!session.isAuthenticated || session.role !== "ADMIN") {
      return NextResponse.json({ error: "Showcase is not published." }, { status: 403 });
    }
  }

  const img = await readShowcaseImage(showcase, side);
  if (!img) {
    return NextResponse.json({ error: "Image not found." }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(img.buffer), {
    status: 200,
    headers: {
      "Content-Type": img.mime,
      "Cache-Control": showcase.is_published ? "public, max-age=300" : "private, no-store",
    },
  });
}
