import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { recordSystemAuditEvent } from "@/lib/grievance-service";

const VALID_LANGS = new Set(["en", "hi", "mr"]);

export async function GET() {
  const session = await getSessionContext();
  if (session.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Forbidden: explicit Admin role required." },
      { status: 403 }
    );
  }
  if (!session.userId) {
    return NextResponse.json({ error: "Unauthorized: no active user ID." }, { status: 401 });
  }

  const db = await getDb();
  const row = (await db
    .prepare(
      "SELECT user_id, email_demo, full_name, role, preferred_language, is_active, created_at FROM users WHERE user_id = ?"
    )
    .get(session.userId)) as Record<string, unknown> | undefined;

  if (!row || String(row.role) !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden: Admin account not found." }, { status: 403 });
  }

  return NextResponse.json({
    ok: true,
    profile: {
      user_id: String(row.user_id),
      email_demo: String(row.email_demo),
      full_name: String(row.full_name),
      role: String(row.role),
      preferred_language: String(row.preferred_language ?? "en"),
      is_active: Boolean(row.is_active),
      created_at: String(row.created_at),
      is_demo: true,
      auth_mode: "Hackathon Demo Auth (synthetic, non-production)",
    },
  });
}

export async function PATCH(req: Request) {
  const session = await getSessionContext();
  if (session.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Forbidden: explicit Admin role required." },
      { status: 403 }
    );
  }
  if (!session.userId) {
    return NextResponse.json({ error: "Unauthorized: no active user ID." }, { status: 401 });
  }

  const body = (await req.json()) as {
    userId?: string;
    full_name?: string;
    preferred_language?: string;
  };

  if (body.userId && body.userId !== session.userId) {
    return NextResponse.json(
      { error: "Forbidden: Admins may only edit their own profile." },
      { status: 403 }
    );
  }

  const fullName = String(body.full_name ?? "").trim();
  const preferredLang = String(body.preferred_language ?? "").trim().toLowerCase();

  if (!fullName || fullName.length < 2 || fullName.length > 80) {
    return NextResponse.json(
      { error: "Display name must be between 2 and 80 characters." },
      { status: 400 }
    );
  }
  if (!VALID_LANGS.has(preferredLang)) {
    return NextResponse.json(
      { error: "Preferred language must be en, hi, or mr." },
      { status: 400 }
    );
  }

  const db = await getDb();
  const existing = (await db
    .prepare("SELECT user_id, email_demo, full_name, role, preferred_language, is_active, created_at FROM users WHERE user_id = ?")
    .get(session.userId)) as Record<string, unknown> | undefined;

  if (!existing || String(existing.role) !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden: Admin account not found." }, { status: 403 });
  }

  await db.prepare("UPDATE users SET full_name = ?, preferred_language = ? WHERE user_id = ?").run(
    fullName,
    preferredLang,
    session.userId
  );

  await recordSystemAuditEvent({
    module: "ADMIN_PROFILE",
    targetId: session.userId,
    session,
    action: "UPDATE_ADMIN_PROFILE",
    reason: "Admin updated own profile display name / preferred language",
    details: {
      before: {
        full_name: String(existing.full_name),
        preferred_language: String(existing.preferred_language ?? "en"),
      },
      after: {
        full_name: fullName,
        preferred_language: preferredLang,
      },
    },
  });

  return NextResponse.json({
    ok: true,
    profile: {
      user_id: String(existing.user_id),
      email_demo: String(existing.email_demo),
      full_name: fullName,
      role: String(existing.role),
      preferred_language: preferredLang,
      is_active: Boolean(existing.is_active),
      created_at: String(existing.created_at),
      is_demo: true,
      auth_mode: "Hackathon Demo Auth (synthetic, non-production)",
    },
  });
}

