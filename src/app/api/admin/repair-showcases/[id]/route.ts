import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { compareBeforeAfterWithGemini } from "@/lib/evidence-verification/gemini-comparison";
import {
  deleteRepairShowcase,
  getRepairShowcaseById,
  readShowcaseImage,
  updateRepairShowcase,
} from "@/lib/evidence-verification/showcase-service";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || session.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin role required." }, { status: 403 });
  }
  const { id } = await context.params;
  const showcaseId = decodeURIComponent(id).trim().toUpperCase();
  const existing = await getRepairShowcaseById(showcaseId);
  if (!existing) {
    return NextResponse.json({ error: "Showcase not found." }, { status: 404 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    isPublished?: boolean;
    permissionConfirmed?: boolean;
    runGemini?: boolean;
  };

  let geminiResult = undefined;
  let geminiError: string | null = null;

  if (body.runGemini) {
    const [bImg, aImg] = await Promise.all([
      readShowcaseImage(existing, "before"),
      readShowcaseImage(existing, "after"),
    ]);
    if (!bImg || !aImg) {
      return NextResponse.json({ error: "Stored showcase images could not be read." }, { status: 404 });
    }
    const gRes = await compareBeforeAfterWithGemini({
      beforeBuffer: bImg.buffer,
      beforeMime: bImg.mime,
      afterBuffer: aImg.buffer,
      afterMime: aImg.mime,
      category: existing.category_name,
      description: `${existing.title} — ${existing.description}`,
    });
    if (gRes.ok && gRes.result) {
      geminiResult = gRes.result;
    } else {
      geminiError = gRes.error || "Gemini comparison failed.";
    }
  }

  const effectivePermission = body.permissionConfirmed ?? existing.permission_confirmed;
  if (body.isPublished === true && !effectivePermission) {
    return NextResponse.json(
      { error: "Please confirm publishing permission (no private/unconsented citizen PII) before publishing." },
      { status: 400 }
    );
  }

  const updated = await updateRepairShowcase(showcaseId, {
    isPublished: body.isPublished,
    permissionConfirmed: body.permissionConfirmed,
    geminiResult,
  });
  return NextResponse.json({
    ok: true,
    item: updated
      ? {
          ...updated,
          before_url: `/api/repair-showcases/${encodeURIComponent(updated.showcase_id)}/image/before`,
          after_url: `/api/repair-showcases/${encodeURIComponent(updated.showcase_id)}/image/after`,
        }
      : null,
    gemini_error: geminiError,
  });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || session.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin role required." }, { status: 403 });
  }
  const { id } = await context.params;
  const showcaseId = decodeURIComponent(id).trim().toUpperCase();
  const ok = await deleteRepairShowcase(showcaseId);
  if (!ok) {
    return NextResponse.json({ error: "Showcase not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
