import { NextResponse } from "next/server";
import { issueSignupOtp, type OtpChannel } from "@/lib/otp-service";

export async function POST(req: Request) {
  let body: { channel?: string; target?: string };
  try {
    body = (await req.json()) as { channel?: string; target?: string };
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const channel = String(body.channel ?? "").toUpperCase();
  if (channel !== "EMAIL" && channel !== "MOBILE") {
    return NextResponse.json({ error: "Channel must be EMAIL or MOBILE." }, { status: 400 });
  }

  const result = await issueSignupOtp(channel as OtpChannel, String(body.target ?? ""));
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.httpStatus });
  }

  return NextResponse.json(result);
}
