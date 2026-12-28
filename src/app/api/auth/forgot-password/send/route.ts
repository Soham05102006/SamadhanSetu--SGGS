import { NextResponse } from "next/server";
import { issuePasswordResetOtp } from "@/lib/otp-service";
import { consumeDistributedRateLimit } from "@/lib/shared-state";

export async function POST(req: Request) {
  let body: { identifier?: string };
  try {
    body = (await req.json()) as { identifier?: string };
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const identifier = String(body.identifier ?? "").trim();
  const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = await consumeDistributedRateLimit({
    key: `pwreset-send:${clientIp}:${identifier.toLowerCase()}`,
    limit: 5,
    windowMs: 10 * 60_000,
    failClosed: true,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many reset requests. Please try again in ${rl.retryAfterSec}s.` },
      { status: rl.backend === "fail-closed" ? 503 : 429 }
    );
  }

  const result = await issuePasswordResetOtp(identifier);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.httpStatus });
  }

  return NextResponse.json(result);
}
