import { NextResponse } from "next/server";
import { issueEmailSignupOtp } from "@/lib/otp-service";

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

  const result = await issueEmailSignupOtp(String(body.target ?? ""));
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.httpStatus });
  }

  return NextResponse.json(result);
}
