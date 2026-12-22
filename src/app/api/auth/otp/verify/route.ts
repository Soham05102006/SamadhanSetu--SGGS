import { NextResponse } from "next/server";
import { verifySignupOtp, type OtpChannel } from "@/lib/otp-service";

export async function POST(req: Request) {
  let body: { channel?: string; target?: string; code?: string };
  try {
    body = (await req.json()) as { channel?: string; target?: string; code?: string };
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const channel = String(body.channel ?? "").toUpperCase();
  if (channel !== "EMAIL" && channel !== "MOBILE") {
    return NextResponse.json({ error: "Channel must be EMAIL or MOBILE." }, { status: 400 });
  }

  const result = verifySignupOtp(
    channel as OtpChannel,
    String(body.target ?? ""),
    String(body.code ?? "")
  );
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.httpStatus });
  }

  return NextResponse.json(result);
}
