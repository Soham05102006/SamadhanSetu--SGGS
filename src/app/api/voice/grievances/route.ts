import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { validateComplaintServiceArea } from "@/lib/city-service";
import { createConfirmedGrievance } from "@/lib/grievance-service";

export const dynamic = "force-dynamic";

function safeTokenMatch(provided: string | null, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Server-to-server intake endpoint for Samadhan Setu AI Voice Service (Asterisk / Exotel).
 * Protected strictly by X-Voice-Service-Token matching SAMADHAN_VOICE_SERVICE_TOKEN.
 * Reuses the exact existing createConfirmedGrievance() pipeline and PostgreSQL database.
 */
export async function POST(req: Request) {
  const expectedToken = process.env.SAMADHAN_VOICE_SERVICE_TOKEN?.trim() || "";
  if (!expectedToken) {
    return NextResponse.json(
      { ok: false, error: "SAMADHAN_VOICE_SERVICE_TOKEN is not configured on the web backend." },
      { status: 503 }
    );
  }
  const providedToken = req.headers.get("x-voice-service-token")?.trim() || null;
  if (!safeTokenMatch(providedToken, expectedToken)) {
    return NextResponse.json({ ok: false, error: "Invalid voice service token." }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    complaintText?: string;
    language?: string;
    taluka?: string;
    locality?: string;
    categoryId?: string;
    callerPhone?: string;
  };

  const complaintText = String(body.complaintText ?? "").trim();
  if (complaintText.length < 5) {
    return NextResponse.json(
      { ok: false, error: "Complaint description is too short to register." },
      { status: 400 }
    );
  }

  const language = body.language === "mr" || body.language === "hi" ? body.language : "en";
  const rawTaluka = String(body.taluka ?? "Nanded").trim() || "Nanded";
  const locality = String(body.locality ?? "Reported via phone call").trim() || "Reported via phone call";

  const areaCheck = await validateComplaintServiceArea({
    cityOrTaluka: rawTaluka,
    locality,
    lat: null,
    lng: null,
  });
  const taluka = areaCheck.ok && areaCheck.normalizedTaluka ? areaCheck.normalizedTaluka : "Nanded";

  const created = await createConfirmedGrievance({
    complaintText: `[AI Voice Call] ${complaintText}`,
    language,
    taluka,
    locality,
    categoryId: body.categoryId ? String(body.categoryId).trim() : undefined,
    citizenName: "Voice Helpline Caller",
    citizenContact: body.callerPhone ? String(body.callerPhone).trim() : undefined,
    citizenUserId: null,
  });

  const rec = created as unknown as Record<string, unknown>;
  const grievanceId =
    typeof rec.grievanceId === "string"
      ? rec.grievanceId
      : typeof rec.grievance_id === "string"
        ? rec.grievance_id
        : null;

  if (!grievanceId) {
    return NextResponse.json(
      { ok: false, error: "Grievance creation returned no reference ID." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    grievanceId,
    status: rec.status ?? "Submitted",
    taluka,
    locality,
  });
}
