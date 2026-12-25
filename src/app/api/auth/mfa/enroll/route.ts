import { NextResponse } from "next/server";
import { resolveAccountSession } from "@/lib/auth";
import { recordSystemAuditEvent } from "@/lib/grievance-service";
import { enrollUserMfa, verifyMfaChallengeToken } from "@/lib/mfa-service";
import { consumeDistributedRateLimit } from "@/lib/shared-state";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { challengeToken?: string };
  const challenge = body.challengeToken ? verifyMfaChallengeToken(body.challengeToken) : null;
  if (!challenge) {
    return NextResponse.json({ error: "Invalid or expired MFA challenge token." }, { status: 401 });
  }

  const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = await consumeDistributedRateLimit({
    key: `mfa_enroll:${challenge.userId}:${clientIp}`,
    limit: 5,
    windowMs: 10 * 60_000,
    failClosed: true,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many MFA enrollment attempts. Try again in ${rl.retryAfterSec}s.` },
      { status: rl.backend === "fail-closed" ? 503 : 429 }
    );
  }

  const enrolled = await enrollUserMfa(challenge.userId);
  const session = await resolveAccountSession(challenge.userId);
  if (session) {
    void recordSystemAuditEvent({
      module: "SECURITY_MFA",
      targetId: challenge.userId,
      session,
      action: "MFA_ENROLL_STARTED",
      reason: `MFA enrollment initiated for ${challenge.userId} (${challenge.role})`,
    }).catch(() => {});
  }

  return NextResponse.json({
    ok: true,
    secretBase32: enrolled.secretBase32,
    otpauthUri: enrolled.otpauthUri,
    recoveryCodes: enrolled.recoveryCodes,
  });
}
