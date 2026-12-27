import { NextResponse } from "next/server";
import { getSessionContext, getSessionCookieOptions, signSessionCookie } from "@/lib/auth";
import { assertInternalStaffSession, changeStaffPassword } from "@/lib/profile-service";

export async function POST(req: Request) {
  const session = await getSessionContext();
  const check = assertInternalStaffSession(session);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  const body = (await req.json().catch(() => ({}))) as {
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  };

  const result = await changeStaffPassword(session, body);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  const refreshedSession = { ...session, mustChangePassword: false };
  const res = NextResponse.json({
    ok: true,
    password_updated_at: result.password_updated_at,
    revoked_other_sessions: result.revoked_other_sessions,
    session: refreshedSession,
  });
  res.cookies.set(
    "samadhan_session",
    signSessionCookie({
      userId: refreshedSession.userId,
      sessionId: refreshedSession.sessionId ?? null,
      role: refreshedSession.role,
      mustChangePassword: false,
      ...(session.mfaVerified === true ? { mfaVerified: true } : {}),
    }),
    getSessionCookieOptions(req)
  );
  return res;
}
