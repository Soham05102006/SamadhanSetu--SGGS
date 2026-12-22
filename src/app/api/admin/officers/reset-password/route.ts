import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { recordSystemAuditEvent } from "@/lib/grievance-service";

export async function POST(req: Request) {
  const session = await getSessionContext();
  if (session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden: explicit Admin role required." }, { status: 403 });
  }

  const body = (await req.json()) as { userId?: string; reason?: string; newPassword?: string };
  if (!body.userId) {
    return NextResponse.json({ error: "userId is required." }, { status: 400 });
  }
  if (body.newPassword !== undefined && body.newPassword.length < 8) {
    return NextResponse.json({ error: "New password must be at least 8 characters." }, { status: 400 });
  }

  const db = await getDb();
  const user = (await db
    .prepare("SELECT user_id, full_name, role FROM users WHERE user_id = ?")
    .get(body.userId)) as { user_id: string; full_name: string; role: string } | undefined;

  if (!user || (user.role !== "DEPT_OFFICER" && user.role !== "CATEGORY_OFFICER")) {
    return NextResponse.json({ error: "Target officer account not found." }, { status: 404 });
  }

  // Generate a one-time reset token or hash the provided password (never plaintext)
  const rawToken = body.newPassword
    ? body.newPassword
    : `RST-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const resetId = `PWR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 60 * 60 * 1000).toISOString();

  await db.prepare(
    `INSERT INTO password_resets (reset_id, user_id, token_hash, initiated_by, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(resetId, user.user_id, tokenHash, session.userId ?? "ADMIN", expiresAt, now.toISOString());

  await db.prepare("UPDATE users SET must_change_password = 1 WHERE user_id = ?").run(user.user_id);

  await recordSystemAuditEvent({
    module: "OFFICER_ACCOUNTS",
    targetId: user.user_id,
    session,
    action: body.newPassword ? "PASSWORD_UPDATED_BY_ADMIN" : "PASSWORD_RESET_INITIATED",
    reason: body.reason?.trim() || `Admin updated password/reset for ${user.full_name}`,
    details: { resetId, expiresAt, mustChangePassword: true },
  });

  return NextResponse.json({
    ok: true,
    resetId,
    oneTimeResetCode: body.newPassword ? undefined : rawToken,
    expiresAt,
    notice: body.newPassword
      ? "Password updated securely (SHA-256 hashed in PostgreSQL; plaintext is never stored or exposed)."
      : "One-time reset code shown once (SHA-256 hashed in PostgreSQL; existing passwords are never exposed).",
  });
}
