import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { compareBeforeAfterWithGemini } from "@/lib/evidence-verification/gemini-comparison";
import { createRepairShowcase, listRepairShowcases } from "@/lib/evidence-verification/showcase-service";

export const dynamic = "force-dynamic";

const ALLOWED_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const MAX_BYTES = 10 * 1024 * 1024;

export async function GET() {
  const session = await getSessionContext();
  if (!session.isAuthenticated || session.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin role required." }, { status: 403 });
  }
  const items = await listRepairShowcases({ publishedOnly: false });
  return NextResponse.json({
    items: items.map((s) => ({
      ...s,
      before_url: `/api/repair-showcases/${encodeURIComponent(s.showcase_id)}/image/before`,
      after_url: `/api/repair-showcases/${encodeURIComponent(s.showcase_id)}/image/after`,
    })),
  });
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || session.role !== "ADMIN" || !session.userId) {
    return NextResponse.json({ error: "Admin role required." }, { status: 403 });
  }

  const form = await req.formData();
  const title = String(form.get("title") ?? "").trim();
  const description = String(form.get("description") ?? "").trim();
  const departmentName = String(form.get("departmentName") ?? "").trim();
  const categoryName = String(form.get("categoryName") ?? "").trim();
  const locality = String(form.get("locality") ?? "").trim();
  const permissionConfirmed = String(form.get("permissionConfirmed") ?? "") === "true";
  const runGemini = String(form.get("runGemini") ?? "true") !== "false";
  const beforeFile = form.get("beforeImage");
  const afterFile = form.get("afterImage");

  if (!title || !departmentName) {
    return NextResponse.json({ error: "Title and department name are required." }, { status: 400 });
  }
  if (!(beforeFile instanceof File) || !(afterFile instanceof File)) {
    return NextResponse.json({ error: "Both Before and After image files are required." }, { status: 400 });
  }
  if (!ALLOWED_MIMES.has(beforeFile.type.toLowerCase()) || !ALLOWED_MIMES.has(afterFile.type.toLowerCase())) {
    return NextResponse.json({ error: "Only JPG, PNG, and WebP images are allowed." }, { status: 400 });
  }
  if (beforeFile.size > MAX_BYTES || afterFile.size > MAX_BYTES) {
    return NextResponse.json({ error: "Each image must be 10 MB or smaller." }, { status: 413 });
  }

  const beforeBuffer = Buffer.from(await beforeFile.arrayBuffer());
  const afterBuffer = Buffer.from(await afterFile.arrayBuffer());

  let geminiResult = null;
  let geminiError: string | null = null;
  if (runGemini) {
    const gRes = await compareBeforeAfterWithGemini({
      beforeBuffer,
      beforeMime: beforeFile.type,
      afterBuffer,
      afterMime: afterFile.type,
      category: categoryName || departmentName,
      description: `${title} — ${description}`,
    });
    if (gRes.ok && gRes.result) {
      geminiResult = gRes.result;
    } else {
      geminiError = gRes.error || "Gemini comparison unavailable.";
    }
  }

  const created = await createRepairShowcase({
    title,
    description,
    departmentName,
    categoryName: categoryName || departmentName,
    locality,
    beforeBuffer,
    beforeMime: beforeFile.type.toLowerCase() === "image/jpg" ? "image/jpeg" : beforeFile.type.toLowerCase(),
    afterBuffer,
    afterMime: afterFile.type.toLowerCase() === "image/jpg" ? "image/jpeg" : afterFile.type.toLowerCase(),
    permissionConfirmed,
    createdByUserId: session.userId,
    geminiResult,
  });

  return NextResponse.json({
    ok: true,
    item: {
      ...created,
      before_url: `/api/repair-showcases/${encodeURIComponent(created.showcase_id)}/image/before`,
      after_url: `/api/repair-showcases/${encodeURIComponent(created.showcase_id)}/image/after`,
    },
    gemini_error: geminiError,
  });
}
