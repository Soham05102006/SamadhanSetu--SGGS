import { NextResponse } from "next/server";
import { previewTriage } from "@/lib/triage";

export async function POST(req: Request) {
  const body = (await req.json()) as {
    complaintText?: string;
    language?: string;
    taluka?: string;
    locality?: string;
    overrideCategoryId?: string;
  };

  if (!body.complaintText || body.complaintText.trim().length < 3) {
    return NextResponse.json(
      { error: "Please enter a complaint description to analyze." },
      { status: 400 }
    );
  }

  const result = await previewTriage({
    complaintText: body.complaintText,
    language: body.language,
    taluka: body.taluka,
    locality: body.locality,
    overrideCategoryId: body.overrideCategoryId,
  });

  return NextResponse.json(result);
}

