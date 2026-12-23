import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  DUPLICATE_MOBILE_MESSAGE,
  isMobileNumberRegistered,
  normalizeMobileNumber,
} from "@/lib/mobile-validation";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rawMobile = searchParams.get("mobile") ?? "";
  const normalized = normalizeMobileNumber(rawMobile);
  if (!normalized) {
    return NextResponse.json({
      valid: false,
      available: false,
      normalized: null,
      message: "Enter a valid 10-digit Indian mobile number.",
    });
  }

  const session = await getSessionContext();
  const db = await getDb();
  const exists = await isMobileNumberRegistered(
    db,
    normalized,
    session.isAuthenticated ? session.userId : null
  );

  return NextResponse.json({
    valid: true,
    normalized,
    available: !exists,
    message: exists ? DUPLICATE_MOBILE_MESSAGE : null,
  });
}
