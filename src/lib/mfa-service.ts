import crypto from "node:crypto";
import { getDb } from "@/lib/db";
import type { UserRole } from "@/lib/types";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const PRIVILEGED_ROLES = new Set<UserRole>(["ADMIN", "DEPT_OFFICER", "CATEGORY_OFFICER", "DEPT_STAFF"]);

let mfaTableReady = false;
let mfaTablePromise: Promise<void> | null = null;

export function isPrivilegedRole(role: UserRole): boolean {
  return PRIVILEGED_ROLES.has(role);
}

export function isPrivilegedMfaEnforced(): boolean {
  return process.env.ENFORCE_PRIVILEGED_MFA === "true";
}

function getMfaEncryptionKey(): Buffer {
  const secret =
    process.env.MFA_ENCRYPTION_KEY?.trim() ||
    process.env.AUTH_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    "samadhansetu-dev-mfa-key";
  return crypto.createHash("sha256").update(`samadhan-mfa-v1:${secret}`).digest();
}

function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getMfaEncryptionKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}.${tag.toString("hex")}.${enc.toString("hex")}`;
}

function decryptSecret(payload: string): string | null {
  try {
    const [ivHex, tagHex, encHex] = payload.split(".");
    if (!ivHex || !tagHex || !encHex) return null;
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      getMfaEncryptionKey(),
      Buffer.from(ivHex, "hex")
    );
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(encHex, "hex")),
      decipher.final(),
    ]);
    return dec.toString("utf8");
  } catch {
    return null;
  }
}

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(str: string): Buffer {
  const clean = str.toUpperCase().replace(/=+$/, "").replace(/\s+/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpCode(secretBase32: string, stepOffset = 0): string {
  const key = base32Decode(secretBase32);
  const counter = Math.floor(Date.now() / 1000 / 30) + stepOffset;
  const msg = Buffer.alloc(8);
  msg.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  msg.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac("sha1", key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, "0");
}

export function verifyTotpCode(secretBase32: string, inputCode: string): boolean {
  const clean = inputCode.trim();
  if (!/^\d{6}$/.test(clean)) return false;
  for (const offset of [-1, 0, 1]) {
    const expected = generateTotpCode(secretBase32, offset);
    if (crypto.timingSafeEqual(Buffer.from(clean), Buffer.from(expected))) {
      return true;
    }
  }
  return false;
}

export function createMfaChallengeToken(userId: string, role: UserRole): string {
  const payload = Buffer.from(
    JSON.stringify({
      purpose: "mfa_challenge",
      userId,
      role,
      exp: Date.now() + 5 * 60_000,
    }),
    "utf8"
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getMfaEncryptionKey())
    .update(payload)
    .digest("hex");
  return `${payload}.${sig}`;
}

export function verifyMfaChallengeToken(
  token: string
): { userId: string; role: UserRole } | null {
  try {
    const [payload, sig] = token.split(".");
    if (!payload || !sig) return null;
    const expectedSig = crypto
      .createHmac("sha256", getMfaEncryptionKey())
      .update(payload)
      .digest("hex");
    if (sig.length !== expectedSig.length) return null;
    if (!crypto.timingSafeEqual(Buffer.from(sig, "utf8"), Buffer.from(expectedSig, "utf8"))) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      purpose?: string;
      userId?: string;
      role?: UserRole;
      exp?: number;
    };
    if (
      parsed.purpose !== "mfa_challenge" ||
      !parsed.userId ||
      !parsed.role ||
      !parsed.exp ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return { userId: parsed.userId, role: parsed.role };
  } catch {
    return null;
  }
}

async function ensureMfaTable(): Promise<void> {
  if (mfaTableReady) return;
  if (!mfaTablePromise) {
    mfaTablePromise = (async () => {
      const db = await getDb();
      await db.exec(
        `CREATE TABLE IF NOT EXISTS user_mfa (
          user_id TEXT PRIMARY KEY,
          totp_secret_enc TEXT NOT NULL,
          mfa_enabled INT NOT NULL DEFAULT 0,
          recovery_hashes_json TEXT NOT NULL DEFAULT '[]',
          enrolled_at TEXT,
          updated_at TEXT
        )`
      );
      mfaTableReady = true;
    })().catch((err) => {
      mfaTablePromise = null;
      throw err;
    });
  }
  return mfaTablePromise;
}

export async function getUserMfaStatus(userId: string): Promise<{ enrolled: boolean }> {
  await ensureMfaTable();
  const db = await getDb();
  const row = await db
    .prepare("SELECT mfa_enabled FROM user_mfa WHERE user_id = ? LIMIT 1")
    .get<{ mfa_enabled: number }>(userId);
  return { enrolled: Boolean(row && Number(row.mfa_enabled) === 1) };
}

export async function enrollUserMfa(userId: string): Promise<{
  secretBase32: string;
  otpauthUri: string;
  recoveryCodes: string[];
}> {
  await ensureMfaTable();
  const secretBase32 = base32Encode(crypto.randomBytes(20));
  const recoveryCodes = Array.from({ length: 8 }, () =>
    crypto.randomBytes(4).toString("hex").toUpperCase()
  );
  const recoveryHashes = recoveryCodes.map((c) =>
    crypto.createHash("sha256").update(`${userId}:${c}`).digest("hex")
  );
  const nowIso = new Date().toISOString();
  const db = await getDb();
  await db
    .prepare(
      `INSERT INTO user_mfa (user_id, totp_secret_enc, mfa_enabled, recovery_hashes_json, enrolled_at, updated_at)
       VALUES (?, ?, 0, ?, ?, ?)
       ON CONFLICT (user_id) DO UPDATE SET
         totp_secret_enc = EXCLUDED.totp_secret_enc,
         mfa_enabled = 0,
         recovery_hashes_json = EXCLUDED.recovery_hashes_json,
         updated_at = EXCLUDED.updated_at`
    )
    .run(userId, encryptSecret(secretBase32), JSON.stringify(recoveryHashes), nowIso, nowIso);

  const otpauthUri = `otpauth://totp/SamadhanSetu:${encodeURIComponent(userId)}?secret=${secretBase32}&issuer=SamadhanSetu`;
  return { secretBase32, otpauthUri, recoveryCodes };
}

export async function verifyUserTotp(userId: string, code: string): Promise<boolean> {
  await ensureMfaTable();
  const db = await getDb();
  const row = await db
    .prepare("SELECT totp_secret_enc, mfa_enabled FROM user_mfa WHERE user_id = ? LIMIT 1")
    .get<{ totp_secret_enc: string; mfa_enabled: number }>(userId);
  if (!row) return false;
  const secret = decryptSecret(row.totp_secret_enc);
  if (!secret || !verifyTotpCode(secret, code)) return false;
  if (Number(row.mfa_enabled) !== 1) {
    await db
      .prepare("UPDATE user_mfa SET mfa_enabled = 1, updated_at = ? WHERE user_id = ?")
      .run(new Date().toISOString(), userId);
  }
  return true;
}

export async function consumeUserRecoveryCode(userId: string, recoveryCode: string): Promise<boolean> {
  await ensureMfaTable();
  const clean = recoveryCode.trim().toUpperCase();
  if (!clean) return false;
  const targetHash = crypto.createHash("sha256").update(`${userId}:${clean}`).digest("hex");
  const db = await getDb();
  return db.transaction(async (tx) => {
    const row = await tx
      .prepare("SELECT mfa_enabled, recovery_hashes_json FROM user_mfa WHERE user_id = ? LIMIT 1 FOR UPDATE")
      .get<{ mfa_enabled: number; recovery_hashes_json: string }>(userId);
    if (!row || Number(row.mfa_enabled) !== 1) return false;
    const hashes = JSON.parse(row.recovery_hashes_json || "[]") as string[];
    const idx = hashes.indexOf(targetHash);
    if (idx === -1) return false;
    hashes.splice(idx, 1);
    await tx
      .prepare("UPDATE user_mfa SET recovery_hashes_json = ?, updated_at = ? WHERE user_id = ?")
      .run(JSON.stringify(hashes), new Date().toISOString(), userId);
    return true;
  });
}
