import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createCitizenSuggestion } from "@/lib/announcement-suggestions-service";
import type { SuggestionCategory } from "@/lib/announcements";

export async function POST(req: Request) {
  const session = await getSessionContext();
  const contentType = req.headers.get("content-type") || "";

  let title = "";
  let category: SuggestionCategory = "OTHER_DISTRICT_UPDATES";
  let affectedLocation = "";
  let description = "";
  let expectedDate: string | null = null;
  let expectedEndDate: string | null = null;
  let informationSource: string | null = null;
  let additionalRemarks: string | null = null;
  let contactInfo: string | null = null;
  let attachment: File | null = null;

  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    title = String(form.get("title") ?? "");
    category = String(form.get("category") ?? "OTHER_DISTRICT_UPDATES") as SuggestionCategory;
    affectedLocation = String(form.get("affectedLocation") ?? "");
    description = String(form.get("description") ?? "");
    expectedDate = form.get("expectedDate") ? String(form.get("expectedDate")) : null;
    expectedEndDate = form.get("expectedEndDate") ? String(form.get("expectedEndDate")) : null;
    informationSource = form.get("informationSource")
      ? String(form.get("informationSource"))
      : null;
    additionalRemarks = form.get("additionalRemarks")
      ? String(form.get("additionalRemarks"))
      : null;
    contactInfo = form.get("contactInfo") ? String(form.get("contactInfo")) : null;
    const fileField = form.get("attachment");
    attachment = fileField instanceof File && fileField.size > 0 ? fileField : null;
  } else {
    const body = (await req.json()) as Record<string, unknown>;
    title = String(body.title ?? "");
    category = String(body.category ?? "OTHER_DISTRICT_UPDATES") as SuggestionCategory;
    affectedLocation = String(body.affectedLocation ?? "");
    description = String(body.description ?? "");
    expectedDate = body.expectedDate ? String(body.expectedDate) : null;
    expectedEndDate = body.expectedEndDate ? String(body.expectedEndDate) : null;
    informationSource = body.informationSource ? String(body.informationSource) : null;
    additionalRemarks = body.additionalRemarks ? String(body.additionalRemarks) : null;
    contactInfo = body.contactInfo ? String(body.contactInfo) : null;
  }

  const res = await createCitizenSuggestion(session, {
    title,
    category,
    affectedLocation,
    description,
    expectedDate,
    expectedEndDate,
    informationSource,
    additionalRemarks,
    contactInfo,
    attachment,
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }

  return NextResponse.json(res, { status: 201 });
}
