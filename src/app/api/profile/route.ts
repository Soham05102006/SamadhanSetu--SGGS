import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  assertInternalStaffSession,
  getStaffProfile,
  listStaffSessions,
  updateStaffPersonalInfo,
} from "@/lib/profile-service";

export async function GET() {
  const session = await getSessionContext();
  const check = assertInternalStaffSession(session);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  const [profile, sessions] = await Promise.all([
    getStaffProfile(session),
    listStaffSessions(session),
  ]);
  if (!profile) {
    return NextResponse.json({ error: "Staff profile not found." }, { status: 404 });
  }

  return NextResponse.json({ ok: true, profile, sessions: sessions ?? [] });
}

export async function PATCH(req: Request) {
  const session = await getSessionContext();
  const check = assertInternalStaffSession(session);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  const body = (await req.json().catch(() => ({}))) as {
    userId?: string;
    first_name?: string;
    last_name?: string;
    email?: string;
    phone?: string;
    preferred_language?: string;
  };

  if (body.userId && body.userId !== session.userId) {
    return NextResponse.json(
      { error: "Forbidden: you may only update your own profile." },
      { status: 403 }
    );
  }

  const result = await updateStaffPersonalInfo(session, body);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, fieldErrors: result.fieldErrors },
      { status: result.status }
    );
  }

  return NextResponse.json({ ok: true, profile: result.profile });
}
