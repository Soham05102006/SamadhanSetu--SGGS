import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createUserSessionRecord, resolveAccountSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { recordSystemAuditEvent } from "@/lib/grievance-service";
import { validateAndConsumeDoubleOtp } from "@/lib/otp-service";
import { validatePasswordComplexity } from "@/lib/password-rules";
import { hashPasswordScrypt } from "@/lib/password-utils";
import type { LangCode } from "@/lib/i18n";

interface SignupBody {
  fullName?: string;
  email?: string;
  mobile?: string;
  emailVerificationToken?: string;
  mobileVerificationToken?: string;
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

function generateCitizenUserId(): string {
  const db = getDb();
  const rows = db
    .prepare("SELECT user_id FROM users WHERE user_id LIKE 'USR-CITIZEN-%'")
    .all() as Array<{ user_id: string }>;

  let maxNum = 4;
  for (const r of rows) {
    const match = String(r.user_id).match(/^USR-CITIZEN-(\d+)$/i);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  const candidate = `USR-CITIZEN-${String(maxNum + 1).padStart(2, "0")}`;
  const exists = db.prepare("SELECT 1 FROM users WHERE user_id = ? LIMIT 1").get(candidate);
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

  const digits = mobileRaw.replace(/[\s\-()]/g, "").replace(/^\+91/, "");
  if (!/^\d{10}$/.test(digits)) {
    return NextResponse.json(
      { error: "Please enter a valid 10-digit mobile number for OTP verification." },
      { status: 400 }
    );
  }
  const normalizedMobile = digits;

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

  const db = getDb();
  const existing = db
    .prepare("SELECT user_id FROM users WHERE LOWER(email_demo) = LOWER(?) LIMIT 1")
    .get(email) as { user_id: string } | undefined;

  if (existing) {
    return NextResponse.json(
      { error: "An account with this email already exists. Please sign in instead." },
      { status: 409 }
    );
  }

  const existingMobile = db
    .prepare(
      "SELECT user_id FROM users WHERE REPLACE(REPLACE(REPLACE(COALESCE(mobile_demo, ''), '+91', ''), ' ', ''), '-', '') = ? LIMIT 1"
    )
    .get(normalizedMobile) as { user_id: string } | undefined;

  if (existingMobile) {
    return NextResponse.json(
      { error: "An account with this mobile number already exists. Please sign in instead." },
      { status: 409 }
    );
  }

  const otpCheck = validateAndConsumeDoubleOtp({
    email,
    emailVerificationToken: String(body.emailVerificationToken ?? ""),
    mobile: normalizedMobile,
    mobileVerificationToken: String(body.mobileVerificationToken ?? ""),
  });
  if (!otpCheck.ok) {
    return NextResponse.json({ error: otpCheck.error }, { status: 400 });
  }

  const userId = generateCitizenUserId();
  const now = new Date().toISOString();
  const { firstName, lastName } = splitFullName(fullName);
  const passwordHash = hashPasswordScrypt(password);

  db.prepare(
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

  const session = resolveAccountSession(userId);
  if (!session) {
    return NextResponse.json({ error: "Unable to initialize citizen session." }, { status: 500 });
  }

  try {
    const ua = req.headers.get("user-agent") ?? "";
    const forwardedFor = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "Local Session";
    session.sessionId = createUserSessionRecord(userId, ua, forwardedFor);
  } catch {
    // ignore non-critical session metadata error
  }

  recordSystemAuditEvent({
    module: "SECURITY_AUTH",
    targetId: userId,
    session,
    action: "CITIZEN_SELF_SIGNUP",
    reason: `New citizen account registered with Email + Mobile double OTP: ${fullName} (${email})`,
    details: { taluka, preferredLanguage, doubleOtpVerified: true },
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

  res.cookies.set("samadhan_session", JSON.stringify(session), {
    path: "/",
    httpOnly: false,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 7,
  });

  return res;
}
