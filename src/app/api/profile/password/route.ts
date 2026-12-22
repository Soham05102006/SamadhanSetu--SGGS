import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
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

  return NextResponse.json({
    ok: true,
    password_updated_at: result.password_updated_at,
    revoked_other_sessions: result.revoked_other_sessions,
  });
}
