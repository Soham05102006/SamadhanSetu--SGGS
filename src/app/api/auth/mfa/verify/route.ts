import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  getSessionCookieOptions,
  parseUserAgentMeta,
  resolveAccountSession,
  signSessionCookie,
} from "@/lib/auth";
import { getDb } from "@/lib/db";
import { recordSystemAuditEvent } from "@/lib/grievance-service";
import { verifyMfaChallengeToken, verifyUserTotp } from "@/lib/mfa-service";
import { consumeDistributedRateLimit } from "@/lib/shared-state";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    challengeToken?: string;
    code?: string;
  };
  const challenge = body.challengeToken ? verifyMfaChallengeToken(body.challengeToken) : null;
  if (!challenge) {
    return NextResponse.json({ error: "Invalid or expired MFA challenge token." }, { status: 401 });
  }

  const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = await consumeDistributedRateLimit({
    key: `mfa_verify:${challenge.userId}:${clientIp}`,
    limit: 5,
    windowMs: 10 * 60_000,
    failClosed: true,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many MFA verification attempts. Try again in ${rl.retryAfterSec}s.` },
      { status: rl.backend === "fail-closed" ? 503 : 429 }
    );
  }

  const ok = await verifyUserTotp(challenge.userId, String(body.code ?? ""));
  const session = await resolveAccountSession(challenge.userId);
  if (!ok || !session) {
    if (session) {
      void recordSystemAuditEvent({
        module: "SECURITY_MFA",
        targetId: challenge.userId,
        session,
        action: "MFA_VERIFY_FAILED",
        reason: `Failed TOTP verification for ${challenge.userId}`,
      }).catch(() => {});
    }
    return NextResponse.json({ error: "Invalid TOTP verification code." }, { status: 401 });
  }

  const nowIso = new Date().toISOString();
  const ua = req.headers.get("user-agent") ?? "";
  const sessionId = `SES-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
  const { browserLabel, deviceLabel } = parseUserAgentMeta(ua);
  const db = await getDb();
  await db
    .prepare(
      `INSERT INTO user_sessions (
        session_id, user_id, user_agent, browser_label, device_label, ip_hint,
        status, created_at, last_active_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`
    )
    .run(sessionId, challenge.userId, ua.slice(0, 300), browserLabel, deviceLabel, clientIp.slice(0, 64), nowIso, nowIso);

  const authedSession = { ...session, sessionId, isAuthenticated: true };
  void recordSystemAuditEvent({
    module: "SECURITY_MFA",
    targetId: challenge.userId,
    session: authedSession,
    action: "MFA_VERIFIED",
    reason: `Privileged MFA verified for ${challenge.userId} (${challenge.role})`,
  }).catch(() => {});

  const res = NextResponse.json({ ok: true, session: authedSession });
  res.cookies.set(
    "samadhan_session",
    signSessionCookie({
      userId: authedSession.userId,
      sessionId,
      role: authedSession.role,
      mustChangePassword: Boolean(authedSession.mustChangePassword),
      mfaVerified: true,
    }),
    getSessionCookieOptions(req)
  );
  return res;
}
