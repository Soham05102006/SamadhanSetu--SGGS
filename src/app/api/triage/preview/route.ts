import { NextResponse } from "next/server";
import { validateComplaintServiceArea } from "@/lib/city-service";
import { previewTriage } from "@/lib/triage";

export async function POST(req: Request) {
  const body = (await req.json()) as {
    complaintText?: string;
    language?: string;
    taluka?: string;
    locality?: string;
    lat?: number;
    lng?: number;
    overrideCategoryId?: string;
  };

  if (!body.complaintText || body.complaintText.trim().length < 3) {
    return NextResponse.json(
      { error: "Please enter a complaint description to analyze." },
      { status: 400 }
    );
  }

  const areaCheck = await validateComplaintServiceArea({
    cityOrTaluka: body.taluka,
    locality: body.locality,
    lat: typeof body.lat === "number" ? body.lat : null,
    lng: typeof body.lng === "number" ? body.lng : null,
  });
  if (!areaCheck.ok) {
    return NextResponse.json({ error: areaCheck.error }, { status: 400 });
  }

  const result = await previewTriage({
    complaintText: body.complaintText,
    language: body.language,
    taluka: areaCheck.normalizedTaluka,
    locality: body.locality,
    overrideCategoryId: body.overrideCategoryId,
  });

  return NextResponse.json(result);
}

