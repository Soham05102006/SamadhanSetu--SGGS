import crypto from "node:crypto";
import { invalidateUserAuthCache } from "./auth";
import { getDb } from "@/lib/db";
import { recordSystemAuditEvent } from "./grievance-service";
import { sendEmailSmart } from "./mail-transport";
import { validatePasswordComplexity } from "./password-rules";
import { hashPasswordScrypt, verifyPasswordScrypt } from "./password-utils";
import type { UserRole } from "./types";

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const VERIFIED_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes
const RESEND_COOLDOWN_MS = 30 * 1000; // 30 seconds
const MAX_VERIFY_ATTEMPTS = 5;

export function normalizeEmailTarget(
  rawEmail: string
): { ok: true; value: string } | { ok: false; error: string } {
  const lower = rawEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lower)) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  return { ok: true, value: lower };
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

export function maskEmailAddress(email: string): string {
  const [local = "", domain = ""] = email.trim().split("@");
  if (!domain) return email;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${"*".repeat(Math.max(3, local.length - visible.length))}@${domain}`;
}

export function isSyntheticInternalEmail(email: string): boolean {
  return /@([^@]+\.)?samadhansetu\.(in|local)$/i.test(email.trim());
}

async function sendOtpEmail(params: {
  toEmail: string;
  code: string;
  heading: string;
  intro: string;
  subject: string;
  text: string;
  footerNote: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const from =
    process.env.SMTP_FROM?.trim() ||
    (process.env.SMTP_USER?.trim() ? `"Samadhan Setu" <${process.env.SMTP_USER.trim()}>` : undefined);

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#FDF8F3;border:1px solid #E9DDD0;border-radius:14px;color:#15110E;">
      <p style="font-size:12px;font-weight:700;color:#C24A18;text-transform:uppercase;letter-spacing:0.06em;margin:0 0 8px;">SamadhanSetu • Nanded District</p>
      <h2 style="margin:0 0 12px;font-size:20px;color:#15110E;">${params.heading}</h2>
      <p style="font-size:14px;line-height:1.6;color:#4A423B;margin:0 0 18px;">
        ${params.intro}
      </p>
      <div style="background:#FFFDFB;border:1px solid #E5D6C6;border-radius:10px;padding:16px;text-align:center;margin-bottom:18px;">
        <span style="font-family:monospace;font-size:30px;font-weight:700;letter-spacing:8px;color:#C24A18;">${params.code}</span>
      </div>
      <p style="font-size:12px;color:#6B615A;margin:0;">
        ${params.footerNote}
      </p>
    </div>
  `;

  try {
    const res = await sendEmailSmart({
      from: from || `"SamadhanSetu Verification" <noreply@samadhansetu.local>`,
      to: params.toEmail,
      subject: params.subject,
      text: params.text,
      html,
    });
    if (!res.ok) {
      return { ok: false, error: `Email delivery failed: ${res.error}` };
    }
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to send verification email.";
    return { ok: false, error: `Email delivery failed: ${message}` };
  }
}

async function verifyOtpRecord(
  channel: "EMAIL" | "PASSWORD_RESET",
  target: string,
  rawCode: string
): Promise<
  | { ok: true; verificationToken: string }
  | { ok: false; error: string; httpStatus: 400 | 429 }
> {
  const code = rawCode.trim();
  if (!/^\d{6}$/.test(code)) {
    return { ok: false, error: "Please enter the 6-digit OTP code.", httpStatus: 400 };
  }

  const db = await getDb();
  const row = await db
    .prepare(
      `SELECT * FROM signup_otps
       WHERE channel = ? AND target = ? AND consumed_at IS NULL
       ORDER BY created_at DESC LIMIT 1`
    )
    .get<{
      otp_id: string;
      otp_hash: string;
      attempts: number;
      verified_token: string | null;
      expires_at: string;
    }>(channel, target);

  if (!row) {
    return {
      ok: false,
      error: "No active OTP found. Please request a new code.",
      httpStatus: 400,
    };
  }

  if (Date.now() > new Date(row.expires_at).getTime()) {
    return {
      ok: false,
      error: "OTP has expired. Please request a new 6-digit code.",
      httpStatus: 400,
    };
  }

  if (row.attempts >= MAX_VERIFY_ATTEMPTS) {
    return {
      ok: false,
      error: "Too many incorrect attempts. Please request a fresh OTP.",
      httpStatus: 429,
    };
  }

  if (!verifyOtpHash(code, row.otp_hash)) {
    await db.prepare("UPDATE signup_otps SET attempts = attempts + 1 WHERE otp_id = ?").run(row.otp_id);
    const remaining = Math.max(0, MAX_VERIFY_ATTEMPTS - (row.attempts + 1));
    return {
      ok: false,
      error:
        remaining > 0
          ? `Incorrect OTP. ${remaining} attempt(s) remaining.`
          : "Incorrect OTP. Maximum attempts reached; please request a new OTP.",
      httpStatus: 400,
    };
  }

  const verificationToken = row.verified_token || crypto.randomUUID();
  const nowIso = new Date().toISOString();
  await db
    .prepare(
      "UPDATE signup_otps SET verified_token = ?, verified_at = COALESCE(verified_at, ?) WHERE otp_id = ?"
    )
    .run(verificationToken, nowIso, row.otp_id);

  return { ok: true, verificationToken };
}

export async function issueEmailSignupOtp(rawEmail: string) {
  const norm = normalizeEmailTarget(rawEmail);
  if (!norm.ok) {
    return { ok: false as const, error: norm.error, httpStatus: 400 as const };
  }
  const target = norm.value;

  const db = await getDb();

  const existingEmail = await db
    .prepare("SELECT user_id FROM users WHERE LOWER(email_demo) = LOWER(?) LIMIT 1")
    .get<{ user_id: string }>(target);
  if (existingEmail) {
    return {
      ok: false as const,
      error: "An account with this email already exists. Please sign in instead.",
      httpStatus: 409 as const,
    };
  }

  const recent = await db
    .prepare(
      "SELECT created_at FROM signup_otps WHERE channel = 'EMAIL' AND target = ? ORDER BY created_at DESC LIMIT 1"
    )
    .get<{ created_at: string }>(target);

  if (recent) {
    const elapsed = Date.now() - new Date(recent.created_at).getTime();
    if (elapsed < RESEND_COOLDOWN_MS) {
      const waitSec = Math.max(1, Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000));
      return {
        ok: false as const,
        error: `Please wait ${waitSec}s before requesting another email OTP.`,
        httpStatus: 429 as const,
      };
    }
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const otpId = `OTP-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();
  const otpHash = hashOtpCode(code);

  const mailRes = await sendOtpEmail({
    toEmail: target,
    code,
    heading: "Citizen Account Verification Code",
    intro:
      "Use the 6-digit OTP below to verify your email address for your new SamadhanSetu Citizen account. This code expires in <strong>10 minutes</strong>.",
    subject: `${code} is your SamadhanSetu email verification OTP`,
    text: `Your SamadhanSetu Citizen signup verification OTP is ${code}. It is valid for 10 minutes. Do not share it with anyone.`,
    footerNote:
      "Do not share this verification code with anyone. If you did not request this signup, you can safely ignore this email.",
  });
  if (!mailRes.ok) {
    return { ok: false as const, error: mailRes.error, httpStatus: 502 as const };
  }

  await db.prepare(
    `INSERT INTO signup_otps (
      otp_id, channel, target, otp_hash, attempts, verified_token, expires_at, verified_at, consumed_at, created_at
    ) VALUES (?, 'EMAIL', ?, ?, 0, NULL, ?, NULL, NULL, ?)`
  ).run(otpId, target, otpHash, expiresAt, nowIso);

  return {
    ok: true as const,
    channel: "EMAIL" as const,
    target,
    expiresInSeconds: OTP_TTL_MS / 1000,
    deliveryMode: "SMTP_EMAIL" as const,
  };
}

export async function verifyEmailSignupOtp(rawEmail: string, rawCode: string) {
  const norm = normalizeEmailTarget(rawEmail);
  if (!norm.ok) {
    return { ok: false as const, error: norm.error, httpStatus: 400 as const };
  }
  const target = norm.value;
  const check = await verifyOtpRecord("EMAIL", target, rawCode);
  if (!check.ok) {
    return check;
  }

  return {
    ok: true as const,
    channel: "EMAIL" as const,
    target,
    verified: true as const,
    verificationToken: check.verificationToken,
  };
}

export async function validateAndConsumeEmailOtp(input: {
  email: string;
  emailVerificationToken: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = await getDb();
  const nowIso = new Date().toISOString();

  // Atomic single-statement claim prevents concurrent replay of the same OTP token
  const emailRow = await db
    .prepare(
      `UPDATE signup_otps
       SET consumed_at = ?
       WHERE otp_id = (
         SELECT otp_id FROM signup_otps
         WHERE channel = 'EMAIL' AND target = ? AND verified_token = ? AND consumed_at IS NULL
         LIMIT 1
       )
       AND consumed_at IS NULL
       RETURNING otp_id, verified_at`
    )
    .get<{ otp_id: string; verified_at: string | null }>(
      nowIso,
      input.email.trim().toLowerCase(),
      input.emailVerificationToken.trim()
    );

  if (!emailRow || !emailRow.verified_at) {
    return { ok: false, error: "Please verify your Email OTP before creating an account." };
  }
  if (Date.now() - new Date(emailRow.verified_at).getTime() > VERIFIED_TOKEN_TTL_MS) {
    return { ok: false, error: "Email verification expired. Please request a fresh Email OTP." };
  }

  return { ok: true };
}

interface ResetLookupUser {
  user_id: string;
  email_demo: string;
  full_name: string;
  role: UserRole;
  password_hash?: string | null;
}

async function findActiveUserByIdentifier(identifier: string): Promise<ResetLookupUser | undefined> {
  const clean = identifier.trim();
  if (!clean) return undefined;
  const db = await getDb();
  return db
    .prepare(
      `SELECT user_id, email_demo, full_name, role, password_hash
       FROM users
       WHERE is_active = 1 AND (LOWER(email_demo) = LOWER(?) OR LOWER(user_id) = LOWER(?))
       LIMIT 1`
    )
    .get<ResetLookupUser>(clean, clean);
}

/**
 * Issues a 6-digit email OTP for self-service password reset using Email or User ID.
 */
export async function issuePasswordResetOtp(rawIdentifier: string) {
  const identifier = rawIdentifier.trim();
  if (!identifier) {
    return { ok: false as const, error: "Please enter your registered Email or User ID.", httpStatus: 400 as const };
  }

  const user = await findActiveUserByIdentifier(identifier);
  if (!user) {
    return {
      ok: true as const,
      delivered: false as const,
      expiresInSeconds: OTP_TTL_MS / 1000,
      message:
        "If an active account matches that Email or User ID, a 6-digit reset OTP has been sent to its registered email.",
    };
  }

  const targetEmail = String(user.email_demo ?? "").trim().toLowerCase();
  if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail) || isSyntheticInternalEmail(targetEmail)) {
    return {
      ok: false as const,
      error: `This internal account uses a non-routable address (${maskEmailAddress(targetEmail || user.user_id)}) and cannot receive reset emails. Please ask your Super Admin to reset your password.`,
      httpStatus: 400 as const,
    };
  }

  const db = await getDb();
  const recent = await db
    .prepare(
      "SELECT created_at FROM signup_otps WHERE channel = 'PASSWORD_RESET' AND target = ? ORDER BY created_at DESC LIMIT 1"
    )
    .get<{ created_at: string }>(user.user_id);

  if (recent) {
    const elapsed = Date.now() - new Date(recent.created_at).getTime();
    if (elapsed < RESEND_COOLDOWN_MS) {
      const waitSec = Math.max(1, Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000));
      return {
        ok: false as const,
        error: `Please wait ${waitSec}s before requesting another reset OTP.`,
        httpStatus: 429 as const,
      };
    }
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const otpId = `OTP-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();
  const otpHash = hashOtpCode(code);

  const mailRes = await sendOtpEmail({
    toEmail: targetEmail,
    code,
    heading: "Password Reset Verification Code",
    intro: `We received a password reset request for <strong>${user.user_id}</strong>. Enter the 6-digit OTP below to continue. This code expires in <strong>10 minutes</strong>.`,
    subject: `${code} is your SamadhanSetu password reset OTP`,
    text: `Your SamadhanSetu password reset OTP for ${user.user_id} is ${code}. It is valid for 10 minutes. If you did not request a reset, ignore this email.`,
    footerNote:
      "Do not share this code with anyone. If you did not request a password reset, your current password remains unchanged.",
  });
  if (!mailRes.ok) {
    return { ok: false as const, error: mailRes.error, httpStatus: 502 as const };
  }

  await db
    .prepare(
      `INSERT INTO signup_otps (
        otp_id, channel, target, otp_hash, attempts, verified_token, expires_at, verified_at, consumed_at, created_at
      ) VALUES (?, 'PASSWORD_RESET', ?, ?, 0, NULL, ?, NULL, NULL, ?)`
    )
    .run(otpId, user.user_id, otpHash, expiresAt, nowIso);

  return {
    ok: true as const,
    delivered: true as const,
    maskedEmail: maskEmailAddress(targetEmail),
    expiresInSeconds: OTP_TTL_MS / 1000,
    message: `A 6-digit password reset OTP has been sent to ${maskEmailAddress(targetEmail)}.`,
  };
}

/**
 * Verifies a password reset OTP and returns a short-lived one-time resetToken.
 */
export async function verifyPasswordResetOtp(rawIdentifier: string, rawCode: string) {
  const identifier = rawIdentifier.trim();
  if (!identifier) {
    return { ok: false as const, error: "Please enter your registered Email or User ID.", httpStatus: 400 as const };
  }

  const user = await findActiveUserByIdentifier(identifier);
  if (!user) {
    return { ok: false as const, error: "Invalid or expired reset OTP.", httpStatus: 400 as const };
  }

  const check = await verifyOtpRecord("PASSWORD_RESET", user.user_id, rawCode);
  if (!check.ok) {
    return check;
  }

  return {
    ok: true as const,
    verified: true as const,
    resetToken: check.verificationToken,
    maskedEmail: maskEmailAddress(user.email_demo),
  };
}

/**
 * Consumes a verified resetToken, updates the user's password, and revokes active sessions.
 */
export async function completePasswordReset(input: {
  identifier: string;
  resetToken: string;
  newPassword: string;
  confirmPassword: string;
}) {
  const identifier = input.identifier.trim();
  const resetToken = input.resetToken.trim();
  const newPassword = input.newPassword ?? "";
  const confirmPassword = input.confirmPassword ?? "";

  if (!identifier || !resetToken) {
    return {
      ok: false as const,
      error: "Please verify your OTP before setting a new password.",
      httpStatus: 400 as const,
    };
  }
  if (newPassword !== confirmPassword) {
    return {
      ok: false as const,
      error: "New password and confirm password do not match.",
      httpStatus: 400 as const,
    };
  }
  const issues = validatePasswordComplexity(newPassword);
  if (issues.length > 0) {
    return {
      ok: false as const,
      error: `Password requirements not met: ${issues.join(", ")}.`,
      httpStatus: 400 as const,
    };
  }

  const user = await findActiveUserByIdentifier(identifier);
  if (!user) {
    return {
      ok: false as const,
      error: "Reset verification expired or invalid. Please request a fresh OTP.",
      httpStatus: 400 as const,
    };
  }

  if (user.password_hash && verifyPasswordScrypt(newPassword, String(user.password_hash))) {
    return {
      ok: false as const,
      error: "New password must be different from your current password.",
      httpStatus: 400 as const,
    };
  }

  const db = await getDb();
  const nowIso = new Date().toISOString();

  const claimed = await db
    .prepare(
      `UPDATE signup_otps
       SET consumed_at = ?
       WHERE otp_id = (
         SELECT otp_id FROM signup_otps
         WHERE channel = 'PASSWORD_RESET' AND target = ? AND verified_token = ? AND consumed_at IS NULL
         LIMIT 1
       )
       AND consumed_at IS NULL
       RETURNING otp_id, verified_at`
    )
    .get<{ otp_id: string; verified_at: string | null }>(nowIso, user.user_id, resetToken);

  if (!claimed || !claimed.verified_at) {
    return {
      ok: false as const,
      error: "Invalid or already used password reset token. Please verify OTP again.",
      httpStatus: 400 as const,
    };
  }
  if (Date.now() - new Date(claimed.verified_at).getTime() > VERIFIED_TOKEN_TTL_MS) {
    return {
      ok: false as const,
      error: "Password reset session expired. Please request a fresh OTP.",
      httpStatus: 400 as const,
    };
  }

  const nextHash = hashPasswordScrypt(newPassword);
  await db
    .prepare(
      `UPDATE users
       SET password_hash = ?, password_updated_at = ?, must_change_password = 0, temp_password_expires_at = NULL
       WHERE user_id = ?`
    )
    .run(nextHash, nowIso, user.user_id);

  await db
    .prepare(
      `UPDATE user_sessions
       SET status = 'REVOKED', revoked_at = ?
       WHERE user_id = ? AND status = 'ACTIVE'`
    )
    .run(nowIso, user.user_id);

  invalidateUserAuthCache(user.user_id, undefined, true);

  await recordSystemAuditEvent({
    module: "SECURITY_AUTH",
    targetId: user.user_id,
    session: {
      userId: user.user_id,
      isAuthenticated: true,
      role: user.role,
      actorName: user.full_name,
      departmentIds: [],
      categoryIds: [],
    },
    action: "SELF_SERVICE_PASSWORD_RESET",
    reason: `Password reset completed via email OTP for ${user.user_id}`,
  });

  return {
    ok: true as const,
    userId: user.user_id,
    email: user.email_demo,
  };
}
