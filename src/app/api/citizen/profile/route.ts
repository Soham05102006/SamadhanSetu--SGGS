import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getCitizenProfileData } from "@/lib/citizen-profile-service";
import { getDb } from "@/lib/db";
import { recordSystemAuditEvent } from "@/lib/grievance-service";
import { invalidateCache } from "@/lib/server-cache";
import type { LangCode } from "@/lib/i18n";

const VALID_LANGS = new Set<LangCode>(["en", "hi", "mr"]);

export async function GET() {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (session.role !== "CITIZEN") {
    return NextResponse.json(
      { error: "Citizen profile endpoint is for citizen accounts only." },
      { status: 403 }
    );
  }

  const data = await getCitizenProfileData(session.userId);
  if (!data) {
    return NextResponse.json({ error: "Citizen account not found." }, { status: 404 });
  }

  return NextResponse.json(data);
}

export async function PATCH(req: Request) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (session.role !== "CITIZEN") {
    return NextResponse.json({ error: "Citizen profile access only." }, { status: 403 });
  }

  let body: {
    fullName?: string;
    mobile?: string;
    taluka?: string;
    preferredLanguage?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const fullName = String(body.fullName ?? "").trim();
  const mobileRaw = String(body.mobile ?? "").trim();
  const taluka = String(body.taluka ?? "").trim() || "Nanded";
  const langCandidate = String(body.preferredLanguage ?? "en").toLowerCase() as LangCode;
  const preferredLanguage: LangCode = VALID_LANGS.has(langCandidate) ? langCandidate : "en";

  if (fullName.length < 2 || fullName.length > 100) {
    return NextResponse.json(
      { error: "Full name must be between 2 and 100 characters." },
      { status: 400 }
    );
  }

  let normalizedMobile: string | null = null;
  if (mobileRaw) {
    const digits = mobileRaw.replace(/[\s\-()]/g, "").replace(/^\+91/, "");
    if (!/^\d{10}$/.test(digits)) {
      return NextResponse.json(
        { error: "Mobile number must be a valid 10-digit Indian mobile number." },
        { status: 400 }
      );
    }
    normalizedMobile = digits;
  }

  const parts = fullName.split(/\s+/);
  const firstName = parts[0] ?? fullName;
  const lastName = parts.slice(1).join(" ");

  const db = await getDb();
  await db.prepare(
    `UPDATE users
     SET full_name = ?, first_name = ?, last_name = ?, mobile_demo = ?, assigned_region = ?, preferred_language = ?
     WHERE user_id = ? AND role = 'CITIZEN'`
  ).run(fullName, firstName, lastName, normalizedMobile, taluka, preferredLanguage, session.userId);

  invalidateCache([
    `citizen:profile:${session.userId}`,
    `auth:session:${session.userId}`,
    `auth:profile:${session.userId}`,
  ]);

  await recordSystemAuditEvent({
    module: "CITIZEN_PROFILE",
    targetId: session.userId,
    session,
    action: "CITIZEN_PROFILE_UPDATED",
    reason: `Citizen ${fullName} updated profile details`,
    details: { taluka, preferredLanguage },
  });

  return NextResponse.json({ ok: true });
}
