import { NextResponse } from "next/server";
import { issueEmailSignupOtp } from "@/lib/otp-service";
import { consumeDistributedRateLimit } from "@/lib/shared-state";

export async function POST(req: Request) {
  let body: { channel?: string; target?: string };
  try {
    body = (await req.json()) as { channel?: string; target?: string };
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const channel = String(body.channel ?? "EMAIL").toUpperCase();
  if (channel !== "EMAIL") {
    return NextResponse.json({ error: "Only EMAIL OTP verification is enabled." }, { status: 400 });
  }

  const target = String(body.target ?? "").trim().toLowerCase();
  const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = await consumeDistributedRateLimit({
    key: `otp:${clientIp}:${target}`,
    limit: 5,
    windowMs: 10 * 60_000,
    failClosed: true,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many OTP requests. Please try again in ${rl.retryAfterSec}s.` },
      { status: rl.backend === "fail-closed" ? 503 : 429 }
    );
  }

  const result = await issueEmailSignupOtp(target);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.httpStatus });
  }

  return NextResponse.json(result);
}
