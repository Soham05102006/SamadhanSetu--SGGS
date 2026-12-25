import crypto from "node:crypto";
import path from "node:path";
import { getEffectiveOfficerPermissions, invalidateUserAuthCache, ROLE_LABELS } from "./auth";
import { getDb } from "./db";
import { recordSystemAuditEvent } from "./grievance-service";
import { getCachedAsync } from "./server-cache";
import {
  DUPLICATE_MOBILE_MESSAGE,
  isMobileNumberRegistered,
  normalizeMobileNumber,
} from "./mobile-validation";
import { validatePasswordComplexity } from "./password-rules";
import { hashPasswordScrypt, verifyPasswordScrypt } from "./password-utils";
import {
  deleteStorageObject,
  downloadStorageObject,
  GRIEVANCE_UPLOADS_BUCKET,
  uploadStorageObject,
} from "./supabase";
import type {
  SessionContext,
  StaffProfileData,
  StaffProfileSessionRecord,
  UserRole,
} from "./types";

const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB
const VALID_LANGS = new Set(["en", "hi", "mr"]);

export function assertInternalStaffSession(session: SessionContext):
  | { ok: true; userId: string; role: Exclude<UserRole, "CITIZEN"> }
  | { ok: false; status: number; error: string } {
  if (!session.userId) {
    return { ok: false, status: 401, error: "Unauthorized: active staff session required." };
  }
  if (session.role === "CITIZEN") {
    return {
      ok: false,
      status: 403,
      error: "Forbidden: Citizen accounts cannot access the internal My Profile module.",
    };
  }
  return { ok: true, userId: session.userId, role: session.role };
}

export function assertMutableStaffSession(session: SessionContext):
  | { ok: true; userId: string; role: Exclude<UserRole, "CITIZEN"> }
  | { ok: false; status: number; error: string } {
  const check = assertInternalStaffSession(session);
  if (!check.ok) return check;
  if (session.isSupervisory || session.readOnly) {
    return {
      ok: false,
      status: 403,
      error: "Forbidden: Read-only supervisory mode cannot modify another staff member's profile.",
    };
  }
  return check;
}

function splitFullName(fullName: string, storedFirst?: string | null, storedLast?: string | null) {
  if (storedFirst && storedFirst.trim()) {
    return {
      first_name: storedFirst.trim(),
      last_name: (storedLast ?? "").trim(),
    };
  }
  // Strip trailing designation / demo annotations like "Meera Joshi — PWD Dept Officer (Demo)"
  const mainPart = fullName.split(/\s*[—–]\s*/)[0]?.replace(/\s*\(Demo\)\s*/gi, "").trim() || fullName.trim();
  const tokens = mainPart.split(/\s+/).filter(Boolean);
  if (tokens.length <= 1) {
    return { first_name: tokens[0] ?? mainPart, last_name: "" };
  }
  return {
    first_name: tokens[0],
    last_name: tokens.slice(1).join(" "),
  };
}

function deriveDesignation(fullName: string, storedDesignation: string | null, role: Exclude<UserRole, "CITIZEN">): string {
  if (storedDesignation && storedDesignation.trim()) return storedDesignation.trim();
  const parts = fullName.replace(/\s*\(Demo\)\s*/gi, "").split(/\s*[—–]\s*/);
  if (parts.length >= 2 && parts[1].trim()) {
    return parts.slice(1).join(" — ").trim();
  }
  if (role === "ADMIN") return "System Administrator";
  return ROLE_LABELS[role] ?? role;
}

export async function getStaffProfile(session: SessionContext): Promise<StaffProfileData | null> {
  const check = assertInternalStaffSession(session);
  if (!check.ok) return null;

  return getCachedAsync(`auth:profile:${check.userId}`, 120_000, async () => {
    const db = await getDb();
    const [row, assigns] = await Promise.all([
      db
        .prepare(
          `SELECT user_id, email_demo, full_name, first_name, last_name, mobile_demo, role,
                  preferred_language, must_change_password, last_login_at, password_hash,
                  password_updated_at, avatar_path, assigned_region, designation,
                  account_status, is_active, created_at
           FROM users
           WHERE user_id = ? LIMIT 1`
        )
        .get<Record<string, unknown>>(check.userId),
      db
        .prepare(
          `SELECT sa.department_id, sa.category_id, d.department_name
           FROM staff_assignments sa
           LEFT JOIN departments d ON d.department_id = sa.department_id
           WHERE sa.user_id = ?`
        )
        .all<{
          department_id: string | null;
          category_id: string | null;
          department_name: string | null;
        }>(check.userId),
    ]);

    if (!row) return null;
    const rawRole = String(row.role) === "DEPT_OPERATOR" ? "DEPT_OFFICER" : String(row.role);
    if (rawRole === "CITIZEN") return null;
    const role = rawRole as Exclude<UserRole, "CITIZEN">;

  const deptIds = Array.from(
    new Set(assigns.map((a) => a.department_id).filter((v): v is string => Boolean(v)))
  );
  const deptNames = Array.from(
    new Set(
      assigns
        .map((a) => a.department_name || a.department_id)
        .filter((v): v is string => Boolean(v))
    )
  );
  const catIds = Array.from(
    new Set(assigns.map((a) => a.category_id).filter((v): v is string => Boolean(v)))
  );

  let departmentLabel = "Not Assigned";
  if (deptNames.length > 0) {
    departmentLabel = deptNames.join(", ");
  } else if (role === "ADMIN") {
    departmentLabel = "Platform Administration";
  } else if (role === "CATEGORY_OFFICER" && catIds.length > 0) {
    departmentLabel = `Category Oversight (${catIds.length} Categories)`;
  }

  const fullName = String(row.full_name);
  const { first_name, last_name } = splitFullName(
    fullName,
    row.first_name ? String(row.first_name) : null,
    row.last_name ? String(row.last_name) : null
  );
  const designation = deriveDesignation(
    fullName,
    row.designation ? String(row.designation) : null,
    role
  );

  const langRaw = String(row.preferred_language ?? "en");
  const preferred_language: "en" | "hi" | "mr" =
    langRaw === "hi" || langRaw === "mr" ? langRaw : "en";

  const avatarPath = row.avatar_path ? String(row.avatar_path) : null;

  return {
    user_id: String(row.user_id),
    email_demo: String(row.email_demo),
    full_name: fullName,
    first_name,
    last_name,
    phone: row.mobile_demo ? String(row.mobile_demo) : "",
    role,
    role_label: ROLE_LABELS[role] ?? role,
    designation,
    department_label: departmentLabel,
    department_ids: deptIds,
    department_names: deptNames,
    category_ids: catIds,
    assigned_region: row.assigned_region ? String(row.assigned_region) : null,
    account_status: String(row.account_status ?? (row.is_active ? "Active" : "Inactive")),
    is_active: Boolean(row.is_active),
    preferred_language,
    avatar_url: avatarPath ? `/api/profile/avatar?v=${encodeURIComponent(avatarPath)}` : null,
    has_password_set: Boolean(row.password_hash),
    must_change_password: Boolean(row.must_change_password),
    two_factor_enabled: false,
    last_login_at: row.last_login_at ? String(row.last_login_at) : null,
    password_updated_at: row.password_updated_at ? String(row.password_updated_at) : null,
    created_at: String(row.created_at),
    permissions: await getEffectiveOfficerPermissions(check.userId, role),
    read_only_supervisory: Boolean(session.isSupervisory || session.readOnly),
    auth_mode: "SamadhanSetu Session RBAC (PostgreSQL)",
  };
  });
}

export async function updateStaffPersonalInfo(
  session: SessionContext,
  input: {
    first_name?: string;
    last_name?: string;
    email?: string;
    phone?: string;
    preferred_language?: string;
  }
): Promise<
  | { ok: true; profile: StaffProfileData }
  | { ok: false; status: number; error: string; fieldErrors?: Record<string, string> }
> {
  const check = assertMutableStaffSession(session);
  if (!check.ok) return check;

  const firstName = String(input.first_name ?? "").trim();
  const lastName = String(input.last_name ?? "").trim();
  const email = String(input.email ?? "").trim().toLowerCase();
  const phone = String(input.phone ?? "").trim();
  const preferredLang = String(input.preferred_language ?? "en").trim().toLowerCase();

  const fieldErrors: Record<string, string> = {};
  if (!firstName || firstName.length < 2 || firstName.length > 50) {
    fieldErrors.first_name = "First name must be between 2 and 50 characters.";
  }
  if (lastName.length > 60) {
    fieldErrors.last_name = "Last name must be 60 characters or fewer.";
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    fieldErrors.email = "Please enter a valid email address.";
  }
  if (phone) {
    const cleanDigits = phone.replace(/[\s\-().]/g, "");
    if (!/^\+?\d{10,13}$/.test(cleanDigits)) {
      fieldErrors.phone = "Phone number must contain 10 to 13 digits (optional + prefix).";
    }
  }
  if (!VALID_LANGS.has(preferredLang)) {
    fieldErrors.preferred_language = "Language must be en, hi, or mr.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      status: 400,
      error: Object.values(fieldErrors)[0],
      fieldErrors,
    };
  }

  const db = await getDb();
  const existing = await db
    .prepare("SELECT user_id, email_demo, full_name, first_name, last_name, mobile_demo, preferred_language, designation FROM users WHERE user_id = ? LIMIT 1")
    .get<Record<string, unknown>>(check.userId);
  if (!existing) {
    return { ok: false, status: 404, error: "User account not found." };
  }

  // Enforce unique email across users
  const duplicateEmail = await db
    .prepare("SELECT user_id FROM users WHERE LOWER(email_demo) = ? AND user_id != ? LIMIT 1")
    .get<{ user_id: string }>(email, check.userId);
  if (duplicateEmail) {
    return {
      ok: false,
      status: 409,
      error: "This email address is already assigned to another account.",
      fieldErrors: { email: "Email address is already in use." },
    };
  }

  if (phone) {
    const normalizedPhone = normalizeMobileNumber(phone);
    if (normalizedPhone) {
      const duplicateMobile = await isMobileNumberRegistered(db, normalizedPhone, check.userId);
      if (duplicateMobile) {
        return {
          ok: false,
          status: 409,
          error: DUPLICATE_MOBILE_MESSAGE,
          fieldErrors: { phone: DUPLICATE_MOBILE_MESSAGE },
        };
      }
    }
  }

  const combinedName = lastName ? `${firstName} ${lastName}` : firstName;
  const existingDesig = existing.designation ? String(existing.designation) : deriveDesignation(String(existing.full_name), null, check.role);

  await db.prepare(
    `UPDATE users
     SET first_name = ?,
         last_name = ?,
         full_name = ?,
         designation = COALESCE(designation, ?),
         email_demo = ?,
         mobile_demo = ?,
         preferred_language = ?
     WHERE user_id = ?`
  ).run(
    firstName,
    lastName,
    combinedName,
    existingDesig,
    email,
    phone || null,
    preferredLang,
    check.userId
  );

  await recordSystemAuditEvent({
    module: "STAFF_PROFILE",
    targetId: check.userId,
    session,
    action: "UPDATE_PERSONAL_INFO",
    reason: `${combinedName} updated personal profile information`,
    details: {
      before: {
        full_name: String(existing.full_name),
        email_demo: String(existing.email_demo),
        mobile_demo: existing.mobile_demo ? String(existing.mobile_demo) : null,
        preferred_language: String(existing.preferred_language ?? "en"),
      },
      after: {
        full_name: combinedName,
        email_demo: email,
        mobile_demo: phone || null,
        preferred_language: preferredLang,
      },
    },
  });

  invalidateUserAuthCache(check.userId);
  const updated = await getStaffProfile(session);
  if (!updated) {
    return { ok: false, status: 500, error: "Failed to reload updated profile." };
  }
  return { ok: true, profile: updated };
}

function detectImageType(buffer: Buffer): { ext: string; mime: string } | null {
  if (buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return { ext: "png", mime: "image/png" };
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: "webp", mime: "image/webp" };
  }
  return null;
}

export async function saveStaffAvatar(
  session: SessionContext,
  file: File
): Promise<{ ok: true; avatar_url: string } | { ok: false; status: number; error: string }> {
  const check = assertMutableStaffSession(session);
  if (!check.ok) return check;

  if (file.size <= 0) {
    return { ok: false, status: 400, error: "Selected image file is empty." };
  }
  if (file.size > MAX_AVATAR_BYTES) {
    return { ok: false, status: 400, error: "Profile picture must be 2 MB or smaller." };
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const detected = detectImageType(bytes);
  if (!detected) {
    return {
      ok: false,
      status: 400,
      error: "Invalid image format. Please upload a valid JPG, PNG, or WebP image.",
    };
  }

  const db = await getDb();
  const prevRow = await db
    .prepare("SELECT avatar_path FROM users WHERE user_id = ? LIMIT 1")
    .get<{ avatar_path?: string | null }>(check.userId);

  const safeUserPrefix = check.userId.replace(/[^A-Za-z0-9_-]/g, "");
  const fileName = `${safeUserPrefix}-${crypto.randomUUID().slice(0, 8)}.${detected.ext}`;
  const objectKey = `avatars/${fileName}`;

  await uploadStorageObject(GRIEVANCE_UPLOADS_BUCKET, objectKey, bytes, detected.mime);

  // Clean up previous avatar object if stored
  if (prevRow?.avatar_path) {
    const prevSafe = path.basename(String(prevRow.avatar_path));
    await deleteStorageObject(GRIEVANCE_UPLOADS_BUCKET, `avatars/${prevSafe}`).catch(() => {});
  }

  await db.prepare("UPDATE users SET avatar_path = ? WHERE user_id = ?").run(fileName, check.userId);

  await recordSystemAuditEvent({
    module: "STAFF_PROFILE",
    targetId: check.userId,
    session,
    action: "UPDATE_PROFILE_AVATAR",
    reason: `Staff member updated profile picture (${detected.mime}, ${file.size} bytes)`,
    details: { fileName, objectKey, mime: detected.mime, sizeBytes: file.size },
  });

  return { ok: true, avatar_url: `/api/profile/avatar?v=${encodeURIComponent(fileName)}` };
}

export async function removeStaffAvatar(
  session: SessionContext
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const check = assertMutableStaffSession(session);
  if (!check.ok) return check;

  const db = await getDb();
  const prevRow = await db
    .prepare("SELECT avatar_path FROM users WHERE user_id = ? LIMIT 1")
    .get<{ avatar_path?: string | null }>(check.userId);

  if (prevRow?.avatar_path) {
    const prevSafe = path.basename(String(prevRow.avatar_path));
    await deleteStorageObject(GRIEVANCE_UPLOADS_BUCKET, `avatars/${prevSafe}`).catch(() => {});
  }

  await db.prepare("UPDATE users SET avatar_path = NULL WHERE user_id = ?").run(check.userId);

  await recordSystemAuditEvent({
    module: "STAFF_PROFILE",
    targetId: check.userId,
    session,
    action: "REMOVE_PROFILE_AVATAR",
    reason: "Staff member removed profile picture",
  });

  return { ok: true };
}

export async function readStaffAvatarFile(
  session: SessionContext
): Promise<{ ok: true; bytes: Buffer; mime: string } | { ok: false; status: number; error: string }> {
  const check = assertInternalStaffSession(session);
  if (!check.ok) return check;

  const db = await getDb();
  const row = await db
    .prepare("SELECT avatar_path FROM users WHERE user_id = ? LIMIT 1")
    .get<{ avatar_path?: string | null }>(check.userId);

  if (!row?.avatar_path) {
    return { ok: false, status: 404, error: "No profile avatar uploaded." };
  }

  const safeName = path.basename(String(row.avatar_path));
  const bytes = await downloadStorageObject(GRIEVANCE_UPLOADS_BUCKET, `avatars/${safeName}`);
  if (!bytes) {
    return { ok: false, status: 404, error: "Avatar file not found." };
  }

  const ext = path.extname(safeName).toLowerCase();
  const mime =
    ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
  return { ok: true, bytes, mime };
}

export { validatePasswordComplexity };

export async function changeStaffPassword(
  session: SessionContext,
  input: {
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  }
): Promise<
  | { ok: true; password_updated_at: string; revoked_other_sessions: number }
  | { ok: false; status: number; error: string }
> {
  const check = assertMutableStaffSession(session);
  if (!check.ok) return check;

  const currentPassword = String(input.currentPassword ?? "");
  const newPassword = String(input.newPassword ?? "");
  const confirmPassword = String(input.confirmPassword ?? "");

  const issues = validatePasswordComplexity(newPassword);
  if (issues.length > 0) {
    return {
      ok: false,
      status: 400,
      error: `New password requirements not met: ${issues.join(", ")}.`,
    };
  }
  if (newPassword !== confirmPassword) {
    return {
      ok: false,
      status: 400,
      error: "New password and confirmation password do not match.",
    };
  }

  const db = await getDb();
  const row = await db
    .prepare("SELECT password_hash FROM users WHERE user_id = ? LIMIT 1")
    .get<{ password_hash?: string | null }>(check.userId);

  if (!row) {
    return { ok: false, status: 404, error: "User account not found." };
  }

  const existingHash = row.password_hash ? String(row.password_hash) : null;
  if (existingHash) {
    if (!currentPassword) {
      return { ok: false, status: 400, error: "Current password is required." };
    }
    let currentValid = verifyPasswordScrypt(currentPassword, existingHash);
    let usedResetId: string | null = null;

    if (!currentValid) {
      // Also check if an active admin-issued one-time reset code matches
      const tokenHash = crypto.createHash("sha256").update(currentPassword.trim()).digest("hex");
      const resetRow = await db
        .prepare(
          `SELECT reset_id, expires_at FROM password_resets
           WHERE user_id = ? AND token_hash = ? AND used_at IS NULL
           ORDER BY created_at DESC LIMIT 1`
        )
        .get<{ reset_id: string; expires_at: string }>(check.userId, tokenHash);
      if (resetRow && Date.parse(resetRow.expires_at) > Date.now()) {
        currentValid = true;
        usedResetId = resetRow.reset_id;
      }
    }

    if (!currentValid) {
      return { ok: false, status: 403, error: "Current password is incorrect." };
    }

    if (verifyPasswordScrypt(newPassword, existingHash)) {
      return {
        ok: false,
        status: 400,
        error: "New password must be different from your current password.",
      };
    }

    if (usedResetId) {
      await db.prepare("UPDATE password_resets SET used_at = ? WHERE reset_id = ?").run(
        new Date().toISOString(),
        usedResetId
      );
    }
  } else if (currentPassword && currentPassword === newPassword) {
    return {
      ok: false,
      status: 400,
      error: "New password must be different from your current entry.",
    };
  }

  const nextHash = hashPasswordScrypt(newPassword);
  const now = new Date().toISOString();

  await db.prepare(
    `UPDATE users
     SET password_hash = ?, password_updated_at = ?, must_change_password = 0, temp_password_expires_at = NULL
     WHERE user_id = ?`
  ).run(nextHash, now, check.userId);
  invalidateUserAuthCache(check.userId);

  // Invalidate all other active sessions for this user
  const revokeInfo = session.sessionId
    ? await db
        .prepare(
          `UPDATE user_sessions
           SET status = 'REVOKED', revoked_at = ?
           WHERE user_id = ? AND status = 'ACTIVE' AND session_id != ?`
        )
        .run(now, check.userId, session.sessionId)
    : await db
        .prepare(
          `UPDATE user_sessions
           SET status = 'REVOKED', revoked_at = ?
           WHERE user_id = ? AND status = 'ACTIVE'`
        )
        .run(now, check.userId);

  const revokedCount = Number(revokeInfo.changes ?? 0);

  await recordSystemAuditEvent({
    module: "SECURITY_AUTH",
    targetId: check.userId,
    session,
    action: "PASSWORD_CHANGED",
    reason: `Staff member updated account password (other sessions revoked: ${revokedCount})`,
    details: { revokedOtherSessions: revokedCount },
  });

  return {
    ok: true,
    password_updated_at: now,
    revoked_other_sessions: revokedCount,
  };
}

export async function listStaffSessions(
  session: SessionContext
): Promise<StaffProfileSessionRecord[] | null> {
  const check = assertInternalStaffSession(session);
  if (!check.ok) return null;

  return getCachedAsync(`auth:sessions:${check.userId}`, 120_000, async () => {
    const db = await getDb();
    const rows = await db
      .prepare(
        `SELECT session_id, browser_label, device_label, ip_hint, status, created_at, last_active_at
         FROM user_sessions
         WHERE user_id = ? AND status = 'ACTIVE'
         ORDER BY last_active_at DESC
         LIMIT 25`
      )
      .all<Record<string, unknown>>(check.userId);

    return rows.map((r) => ({
      session_id: String(r.session_id),
      browser_label: String(r.browser_label),
      device_label: String(r.device_label),
      ip_hint: String(r.ip_hint),
      status: String(r.status) as "ACTIVE" | "REVOKED",
      created_at: String(r.created_at),
      last_active_at: String(r.last_active_at),
      is_current: Boolean(session.sessionId && String(r.session_id) === session.sessionId),
    }));
  });
}

export async function revokeStaffSessions(
  session: SessionContext,
  target: { mode: "ONE"; sessionId: string } | { mode: "ALL_OTHERS" }
): Promise<{ ok: true; revokedCount: number } | { ok: false; status: number; error: string }> {
  const check = assertMutableStaffSession(session);
  if (!check.ok) return check;

  const db = await getDb();
  const now = new Date().toISOString();

  if (target.mode === "ONE") {
    if (session.sessionId && target.sessionId === session.sessionId) {
      return {
        ok: false,
        status: 400,
        error: "You cannot revoke your active current session from this list. Use Logout instead.",
      };
    }
    const existing = await db
      .prepare(
        "SELECT session_id, user_id, status FROM user_sessions WHERE session_id = ? LIMIT 1"
      )
      .get<{ session_id: string; user_id: string; status: string }>(target.sessionId);

    if (!existing) {
      return { ok: false, status: 404, error: "Session not found." };
    }
    // Ownership check: strictly prevent revoking another staff member's session
    if (existing.user_id !== check.userId) {
      return {
        ok: false,
        status: 403,
        error: "Forbidden: you may only revoke your own sessions.",
      };
    }
    if (existing.status !== "ACTIVE") {
      return { ok: true, revokedCount: 0 };
    }

    await db.prepare(
      "UPDATE user_sessions SET status = 'REVOKED', revoked_at = ? WHERE session_id = ? AND user_id = ?"
    ).run(now, target.sessionId, check.userId);
    invalidateUserAuthCache(check.userId, target.sessionId);

    await recordSystemAuditEvent({
      module: "SECURITY_AUTH",
      targetId: check.userId,
      session,
      action: "SESSION_REVOKED",
      reason: `Staff member revoked session ${target.sessionId}`,
      details: { sessionId: target.sessionId },
    });

    return { ok: true, revokedCount: 1 };
  }

  const res = session.sessionId
    ? await db
        .prepare(
          `UPDATE user_sessions
           SET status = 'REVOKED', revoked_at = ?
           WHERE user_id = ? AND status = 'ACTIVE' AND session_id != ?`
        )
        .run(now, check.userId, session.sessionId)
    : await db
        .prepare(
          `UPDATE user_sessions
           SET status = 'REVOKED', revoked_at = ?
           WHERE user_id = ? AND status = 'ACTIVE'`
        )
        .run(now, check.userId);

  const revokedCount = Number(res.changes ?? 0);
  invalidateUserAuthCache(check.userId, undefined, true);
  await recordSystemAuditEvent({
    module: "SECURITY_AUTH",
    targetId: check.userId,
    session,
    action: "OTHER_SESSIONS_REVOKED",
    reason: `Staff member signed out from ${revokedCount} other session(s)`,
    details: { revokedCount },
  });

  return { ok: true, revokedCount };
}
