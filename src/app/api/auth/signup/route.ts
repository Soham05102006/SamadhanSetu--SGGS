import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createUserSessionRecord, resolveAccountSession } from "@/lib/auth";
import { getSessionCookieOptions, signSessionCookie } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { recordSystemAuditEvent } from "@/lib/grievance-service";
import { validateAndConsumeEmailOtp } from "@/lib/otp-service";
import {
  DUPLICATE_MOBILE_MESSAGE,
  isMobileNumberRegistered,
  normalizeMobileNumber,
} from "@/lib/mobile-validation";
import { validatePasswordComplexity } from "@/lib/password-rules";
import { hashPasswordScrypt } from "@/lib/password-utils";
import type { LangCode } from "@/lib/i18n";

interface SignupBody {
  fullName?: string;
  email?: string;
  mobile?: string;
  emailVerificationToken?: string;
  taluka?: string;
  preferredLanguage?: string;
  password?: string;
  confirmPassword?: string;
}

const VALID_LANGS = new Set<LangCode>(["en", "hi", "mr"]);

function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/);
  const firstName = parts[0] ?? fullName.trim();
  const lastName = parts.slice(1).join(" ");
  return { firstName, lastName };
}

async function generateCitizenUserId(): Promise<string> {
  const db = await getDb();
  const rows = (await db
    .prepare("SELECT user_id FROM users WHERE user_id LIKE 'USR-CITIZEN-%'")
    .all()) as Array<{ user_id: string }>;

  let maxNum = 4;
  for (const r of rows) {
    const match = String(r.user_id).match(/^USR-CITIZEN-(\d+)$/i);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  const candidate = `USR-CITIZEN-${String(maxNum + 1).padStart(2, "0")}`;
  const exists = await db.prepare("SELECT 1 FROM users WHERE user_id = ? LIMIT 1").get(candidate);
  if (!exists) return candidate;
  return `USR-CITIZEN-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}

export async function POST(req: Request) {
  let body: SignupBody;
  try {
    body = (await req.json()) as SignupBody;
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const fullName = String(body.fullName ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  const mobileRaw = String(body.mobile ?? "").trim();
  const taluka = String(body.taluka ?? "").trim() || "Nanded";
  const langCandidate = String(body.preferredLanguage ?? "en").toLowerCase() as LangCode;
  const preferredLanguage: LangCode = VALID_LANGS.has(langCandidate) ? langCandidate : "en";
  const password = String(body.password ?? "");
  const confirmPassword = String(body.confirmPassword ?? "");

  if (fullName.length < 2 || fullName.length > 100) {
    return NextResponse.json(
      { error: "Full name must be between 2 and 100 characters." },
      { status: 400 }
    );
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
  }

  let normalizedMobile: string | null = null;
  if (mobileRaw) {
    const parsed = normalizeMobileNumber(mobileRaw);
    if (!parsed) {
      return NextResponse.json(
        { error: "Mobile number must be a valid 10-digit Indian mobile number." },
        { status: 400 }
      );
    }
    normalizedMobile = parsed;
  }

  const issues = validatePasswordComplexity(password);
  if (issues.length > 0) {
    return NextResponse.json(
      { error: `Password requirements not met: ${issues.join(", ")}.` },
      { status: 400 }
    );
  }
  if (password !== confirmPassword) {
    return NextResponse.json(
      { error: "Password and confirm password do not match." },
      { status: 400 }
    );
  }

  const db = await getDb();
  const existing = (await db
    .prepare("SELECT user_id FROM users WHERE LOWER(email_demo) = LOWER(?) LIMIT 1")
    .get(email)) as { user_id: string } | undefined;

  if (existing) {
    return NextResponse.json(
      { error: "An account with this email already exists. Please sign in instead." },
      { status: 409 }
    );
  }

  if (normalizedMobile) {
    const mobileTaken = await isMobileNumberRegistered(db, normalizedMobile);
    if (mobileTaken) {
      return NextResponse.json(
        { error: DUPLICATE_MOBILE_MESSAGE },
        { status: 409 }
      );
    }
  }

  const otpCheck = await validateAndConsumeEmailOtp({
    email,
    emailVerificationToken: String(body.emailVerificationToken ?? ""),
  });
  if (!otpCheck.ok) {
    return NextResponse.json({ error: otpCheck.error }, { status: 400 });
  }

  const userId = await generateCitizenUserId();
  const now = new Date().toISOString();
  const { firstName, lastName } = splitFullName(fullName);
  const passwordHash = hashPasswordScrypt(password);

  await db.prepare(
    `INSERT INTO users (
      user_id, email_demo, full_name, first_name, last_name, role,
      preferred_language, mobile_demo, assigned_region,
      verification_status, account_status, password_hash, password_updated_at,
      must_change_password, last_login_at, is_active, created_at
    ) VALUES (?, ?, ?, ?, ?, 'CITIZEN', ?, ?, ?, 'Verified', 'Active', ?, ?, 0, ?, 1, ?)`
  ).run(
    userId,
    email,
    fullName,
    firstName,
    lastName,
    preferredLanguage,
    normalizedMobile,
    taluka,
    passwordHash,
    now,
    now,
    now
  );

  const session = await resolveAccountSession(userId);
  if (!session) {
    return NextResponse.json({ error: "Unable to initialize citizen session." }, { status: 500 });
  }

  try {
    const ua = req.headers.get("user-agent") ?? "";
    const forwardedFor = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "Local Session";
    session.sessionId = await createUserSessionRecord(userId, ua, forwardedFor);
  } catch {
    // ignore non-critical session metadata error
  }

  await recordSystemAuditEvent({
    module: "SECURITY_AUTH",
    targetId: userId,
    session,
    action: "CITIZEN_SELF_SIGNUP",
    reason: `New citizen account registered with Email OTP: ${fullName} (${email})`,
    details: { taluka, preferredLanguage, emailOtpVerified: true },
  });

  const res = NextResponse.json(
    {
      session,
      user: {
        userId,
        fullName,
        email,
        taluka,
        role: "CITIZEN" as const,
      },
    },
    { status: 201 }
  );

  res.cookies.set(
    "samadhan_session",
    signSessionCookie({
      userId: session.userId,
      role: session.role,
    }),
    getSessionCookieOptions(req)
  );

  return res;
}
