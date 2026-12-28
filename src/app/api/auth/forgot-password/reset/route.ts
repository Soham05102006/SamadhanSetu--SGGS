import { NextResponse } from "next/server";
import { completePasswordReset } from "@/lib/otp-service";
import { resetDistributedRateLimit } from "@/lib/shared-state";

export async function POST(req: Request) {
  let body: {
    identifier?: string;
    resetToken?: string;
    newPassword?: string;
    confirmPassword?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const identifier = String(body.identifier ?? "").trim();
  const result = await completePasswordReset({
    identifier,
    resetToken: String(body.resetToken ?? ""),
    newPassword: String(body.newPassword ?? ""),
    confirmPassword: String(body.confirmPassword ?? ""),
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.httpStatus });
  }

  const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  await Promise.all([
    resetDistributedRateLimit(`login:${identifier.toLowerCase()}:${clientIp}`),
    resetDistributedRateLimit(`login:${result.userId.toLowerCase()}:${clientIp}`),
    resetDistributedRateLimit(`login:${result.email.toLowerCase()}:${clientIp}`),
  ]).catch(() => {});

  return NextResponse.json({
    ok: true,
    message: "Your password has been updated. You can now sign in with your new password.",
  });
}
