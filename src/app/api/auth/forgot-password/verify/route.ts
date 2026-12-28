import { NextResponse } from "next/server";
import { verifyPasswordResetOtp } from "@/lib/otp-service";
import { consumeDistributedRateLimit } from "@/lib/shared-state";

export async function POST(req: Request) {
  let body: { identifier?: string; code?: string };
  try {
    body = (await req.json()) as { identifier?: string; code?: string };
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const identifier = String(body.identifier ?? "").trim();
  const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = await consumeDistributedRateLimit({
    key: `pwreset-verify:${clientIp}:${identifier.toLowerCase()}`,
    limit: 10,
    windowMs: 10 * 60_000,
    failClosed: true,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many verification attempts. Please try again in ${rl.retryAfterSec}s.` },
      { status: rl.backend === "fail-closed" ? 503 : 429 }
    );
  }

  const result = await verifyPasswordResetOtp(identifier, String(body.code ?? ""));
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.httpStatus });
  }

  return NextResponse.json(result);
}
