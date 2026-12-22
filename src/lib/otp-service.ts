import crypto from "node:crypto";
import nodemailer from "nodemailer";
import { getDb } from "@/lib/db";

export type OtpChannel = "EMAIL" | "MOBILE";

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const VERIFIED_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes to complete signup after verifying
const RESEND_COOLDOWN_MS = 30 * 1000; // 30 seconds
const MAX_VERIFY_ATTEMPTS = 5;

function ensureOtpTable() {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS signup_otps (
      otp_id TEXT PRIMARY KEY,
      channel TEXT NOT NULL,
      target TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      verified_token TEXT,
      expires_at TEXT NOT NULL,
      verified_at TEXT,
      consumed_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_signup_otps_lookup
      ON signup_otps(channel, target, created_at DESC);
  `);
}

export function normalizeOtpTarget(
  channel: OtpChannel,
  rawTarget: string
): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = rawTarget.trim();
  if (channel === "EMAIL") {
    const lower = trimmed.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lower)) {
      return { ok: false, error: "Please enter a valid email address." };
    }
    return { ok: true, value: lower };
  }

  const digits = trimmed.replace(/[\s\-()]/g, "").replace(/^\+91/, "");
  if (!/^\d{10}$/.test(digits)) {
    return { ok: false, error: "Mobile number must be a valid 10-digit Indian mobile number." };
  }
  return { ok: true, value: digits };
}

function hashOtpCode(code: string, existingSalt?: string): string {
  const salt = existingSalt ?? crypto.randomBytes(16).toString("hex");
  const digest = crypto.createHmac("sha256", salt).update(code).digest("hex");
  return `${salt}:${digest}`;
}

function verifyOtpHash(code: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(":");
  if (!salt || !expectedHex) return false;
  const [, candidateHex] = hashOtpCode(code, salt).split(":");
  const a = Buffer.from(expectedHex, "hex");
  const b = Buffer.from(candidateHex, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function sendRealEmailOtp(toEmail: string, code: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  if (!host || !user || !pass) {
    return { ok: false, error: "SMTP email credentials are not configured on the server." };
  }

  const port = Number(process.env.SMTP_PORT || 587);
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#FDF8F3;border:1px solid #E9DDD0;border-radius:14px;color:#15110E;">
      <p style="font-size:12px;font-weight:700;color:#C24A18;text-transform:uppercase;letter-spacing:0.06em;margin:0 0 8px;">SamadhanSetu • Nanded District</p>
      <h2 style="margin:0 0 12px;font-size:20px;color:#15110E;">Citizen Account Verification Code</h2>
      <p style="font-size:14px;line-height:1.6;color:#4A423B;margin:0 0 18px;">
        Use the 6-digit OTP below to verify your email address for your new SamadhanSetu Citizen account. This code expires in <strong>10 minutes</strong>.
      </p>
      <div style="background:#FFFDFB;border:1px solid #E5D6C6;border-radius:10px;padding:16px;text-align:center;margin-bottom:18px;">
        <span style="font-family:monospace;font-size:30px;font-weight:700;letter-spacing:8px;color:#C24A18;">${code}</span>
      </div>
      <p style="font-size:12px;color:#6B615A;margin:0;">
        Do not share this verification code with anyone. If you did not request this signup, you can safely ignore this email.
      </p>
    </div>
  `;

  try {
    await transporter.sendMail({
      from: `"SamadhanSetu Verification" <${user}>`,
      to: toEmail,
      subject: `${code} is your SamadhanSetu email verification OTP`,
      text: `Your SamadhanSetu Citizen signup verification OTP is ${code}. It is valid for 10 minutes. Do not share it with anyone.`,
      html,
    });
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to send verification email.";
    return { ok: false, error: `Email delivery failed: ${message}` };
  }
}

function isTwilioConfigured(): boolean {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID?.trim() &&
      process.env.TWILIO_AUTH_TOKEN?.trim() &&
      process.env.TWILIO_FROM_NUMBER?.trim()
  );
}

async function sendRealMobileOtpViaTwilio(
  mobileDigits: string,
  code: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim() ?? "";
  const token = process.env.TWILIO_AUTH_TOKEN?.trim() ?? "";
  const from = process.env.TWILIO_FROM_NUMBER?.trim() ?? "";
  if (!sid || !token || !from) {
    return { ok: false, error: "Twilio SMS credentials are not configured." };
  }

  const params = new URLSearchParams();
  params.set("To", `+91${mobileDigits}`);
  params.set("From", from);
  params.set(
    "Body",
    `SamadhanSetu verification code: ${code}. Valid for 10 minutes. Do not share this OTP.`
  );

  try {
    const auth = Buffer.from(`${sid}:${token}`).toString("base64");
    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${auth}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: params.toString(),
      }
    );
    const data = (await res.json().catch(() => ({}))) as { message?: string; code?: number };
    if (!res.ok) {
      return {
        ok: false,
        error: `Twilio SMS failed${data.code ? ` (${data.code})` : ""}: ${data.message ?? "Unable to deliver SMS."}`,
      };
    }
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Network error contacting Twilio.";
    return { ok: false, error: `Twilio SMS failed: ${message}` };
  }
}

export async function issueSignupOtp(channel: OtpChannel, rawTarget: string) {
  const norm = normalizeOtpTarget(channel, rawTarget);
  if (!norm.ok) {
    return { ok: false as const, error: norm.error, httpStatus: 400 as const };
  }
  const target = norm.value;

  ensureOtpTable();
  const db = getDb();

  if (channel === "EMAIL") {
    const existingEmail = db
      .prepare("SELECT user_id FROM users WHERE LOWER(email_demo) = LOWER(?) LIMIT 1")
      .get(target) as { user_id: string } | undefined;
    if (existingEmail) {
      return {
        ok: false as const,
        error: "An account with this email already exists. Please sign in instead.",
        httpStatus: 409 as const,
      };
    }
  } else {
    const existingMobile = db
      .prepare(
        "SELECT user_id FROM users WHERE REPLACE(REPLACE(REPLACE(COALESCE(mobile_demo, ''), '+91', ''), ' ', ''), '-', '') = ? LIMIT 1"
      )
      .get(target) as { user_id: string } | undefined;
    if (existingMobile) {
      return {
        ok: false as const,
        error: "An account with this mobile number already exists. Please sign in instead.",
        httpStatus: 409 as const,
      };
    }
  }

  const recent = db
    .prepare(
      "SELECT created_at FROM signup_otps WHERE channel = ? AND target = ? ORDER BY created_at DESC LIMIT 1"
    )
    .get(channel, target) as { created_at: string } | undefined;

  if (recent) {
    const elapsed = Date.now() - new Date(recent.created_at).getTime();
    if (elapsed < RESEND_COOLDOWN_MS) {
      const waitSec = Math.max(1, Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000));
      return {
        ok: false as const,
        error: `Please wait ${waitSec}s before requesting another ${channel === "EMAIL" ? "email" : "mobile"} OTP.`,
        httpStatus: 429 as const,
      };
    }
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const otpId = `OTP-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();
  const otpHash = hashOtpCode(code);

  let mobileDeliveryMode: "TWILIO_SMS" | "DEMO_SMS" = "DEMO_SMS";
  if (channel === "EMAIL") {
    const mailRes = await sendRealEmailOtp(target, code);
    if (!mailRes.ok) {
      return { ok: false as const, error: mailRes.error, httpStatus: 502 as const };
    }
  } else if (isTwilioConfigured()) {
    const smsRes = await sendRealMobileOtpViaTwilio(target, code);
    if (!smsRes.ok) {
      return { ok: false as const, error: smsRes.error, httpStatus: 502 as const };
    }
    mobileDeliveryMode = "TWILIO_SMS";
  }

  db.prepare(
    `INSERT INTO signup_otps (
      otp_id, channel, target, otp_hash, attempts, verified_token, expires_at, verified_at, consumed_at, created_at
    ) VALUES (?, ?, ?, ?, 0, NULL, ?, NULL, NULL, ?)`
  ).run(otpId, channel, target, otpHash, expiresAt, nowIso);

  return {
    ok: true as const,
    channel,
    target,
    expiresInSeconds: OTP_TTL_MS / 1000,
    deliveryMode: channel === "EMAIL" ? ("SMTP_EMAIL" as const) : mobileDeliveryMode,
    demoOtp: channel === "MOBILE" && mobileDeliveryMode === "DEMO_SMS" ? code : undefined,
  };
}

export function verifySignupOtp(channel: OtpChannel, rawTarget: string, rawCode: string) {
  const norm = normalizeOtpTarget(channel, rawTarget);
  if (!norm.ok) {
    return { ok: false as const, error: norm.error, httpStatus: 400 as const };
  }
  const target = norm.value;
  const code = rawCode.trim();
  if (!/^\d{6}$/.test(code)) {
    return { ok: false as const, error: "Please enter the 6-digit OTP code.", httpStatus: 400 as const };
  }

  ensureOtpTable();
  const db = getDb();
  const row = db
    .prepare(
      `SELECT * FROM signup_otps
       WHERE channel = ? AND target = ? AND consumed_at IS NULL
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(channel, target) as
    | {
        otp_id: string;
        otp_hash: string;
        attempts: number;
        verified_token: string | null;
        expires_at: string;
      }
    | undefined;

  if (!row) {
    return {
      ok: false as const,
      error: `No active ${channel === "EMAIL" ? "email" : "mobile"} OTP found. Please request a new code.`,
      httpStatus: 400 as const,
    };
  }

  if (Date.now() > new Date(row.expires_at).getTime()) {
    return {
      ok: false as const,
      error: "OTP has expired. Please request a new 6-digit code.",
      httpStatus: 400 as const,
    };
  }

  if (row.attempts >= MAX_VERIFY_ATTEMPTS) {
    return {
      ok: false as const,
      error: "Too many incorrect attempts. Please request a fresh OTP.",
      httpStatus: 429 as const,
    };
  }

  if (!verifyOtpHash(code, row.otp_hash)) {
    db.prepare("UPDATE signup_otps SET attempts = attempts + 1 WHERE otp_id = ?").run(row.otp_id);
    const remaining = Math.max(0, MAX_VERIFY_ATTEMPTS - (row.attempts + 1));
    return {
      ok: false as const,
      error:
        remaining > 0
          ? `Incorrect OTP. ${remaining} attempt(s) remaining.`
          : "Incorrect OTP. Maximum attempts reached; please request a new OTP.",
      httpStatus: 400 as const,
    };
  }

  const verificationToken = row.verified_token || crypto.randomUUID();
  const nowIso = new Date().toISOString();
  db.prepare(
    "UPDATE signup_otps SET verified_token = ?, verified_at = COALESCE(verified_at, ?) WHERE otp_id = ?"
  ).run(verificationToken, nowIso, row.otp_id);

  return {
    ok: true as const,
    channel,
    target,
    verified: true as const,
    verificationToken,
  };
}

export function validateAndConsumeDoubleOtp(input: {
  email: string;
  emailVerificationToken: string;
  mobile: string;
  mobileVerificationToken: string;
}): { ok: true } | { ok: false; error: string } {
  ensureOtpTable();
  const db = getDb();

  const emailRow = db
    .prepare(
      `SELECT otp_id, verified_at FROM signup_otps
       WHERE channel = 'EMAIL' AND target = ? AND verified_token = ? AND consumed_at IS NULL
       LIMIT 1`
    )
    .get(input.email.trim().toLowerCase(), input.emailVerificationToken.trim()) as
    | { otp_id: string; verified_at: string | null }
    | undefined;

  if (!emailRow || !emailRow.verified_at) {
    return { ok: false, error: "Please verify your Email OTP before creating an account." };
  }
  if (Date.now() - new Date(emailRow.verified_at).getTime() > VERIFIED_TOKEN_TTL_MS) {
    return { ok: false, error: "Email verification expired. Please request a fresh Email OTP." };
  }

  const mobileNorm = normalizeOtpTarget("MOBILE", input.mobile);
  if (!mobileNorm.ok) {
    return { ok: false, error: mobileNorm.error };
  }

  const mobileRow = db
    .prepare(
      `SELECT otp_id, verified_at FROM signup_otps
       WHERE channel = 'MOBILE' AND target = ? AND verified_token = ? AND consumed_at IS NULL
       LIMIT 1`
    )
    .get(mobileNorm.value, input.mobileVerificationToken.trim()) as
    | { otp_id: string; verified_at: string | null }
    | undefined;

  if (!mobileRow || !mobileRow.verified_at) {
    return { ok: false, error: "Please verify your Mobile Number OTP before creating an account." };
  }
  if (Date.now() - new Date(mobileRow.verified_at).getTime() > VERIFIED_TOKEN_TTL_MS) {
    return { ok: false, error: "Mobile verification expired. Please request a fresh Mobile OTP." };
  }

  const nowIso = new Date().toISOString();
  db.prepare("UPDATE signup_otps SET consumed_at = ? WHERE otp_id IN (?, ?)").run(
    nowIso,
    emailRow.otp_id,
    mobileRow.otp_id
  );

  return { ok: true };
}
