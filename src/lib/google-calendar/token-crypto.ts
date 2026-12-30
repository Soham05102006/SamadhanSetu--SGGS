import crypto from "node:crypto";

export const GCAL_STATE_COOKIE = "ss_gcal_oauth_state";
const AES_PREFIX = "v1:";
const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes

function getSecretSeed(): string {
  return (
    process.env.TOKEN_ENCRYPTION_KEY?.trim() ||
    process.env.AUTH_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    "samadhansetu-local-token-encryption-seed-v1"
  );
}

function deriveAesKey(): Buffer {
  return crypto.scryptSync(getSecretSeed(), "samadhansetu-gcal-token-salt-v1", 32);
}

function deriveHmacKey(): Buffer {
  return crypto.scryptSync(getSecretSeed(), "samadhansetu-gcal-oauth-state-salt-v1", 32);
}

/**
 * Encrypt a Google refresh token using AES-256-GCM before storing in PostgreSQL.
 */
export function encryptRefreshToken(plaintext: string): string {
  const value = plaintext.trim();
  if (!value) {
    throw new Error("Cannot encrypt an empty refresh token.");
  }
  const key = deriveAesKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${AES_PREFIX}${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

/**
 * Decrypt a stored AES-256-GCM encrypted refresh token.
 */
export function decryptRefreshToken(ciphertext: string): string {
  if (!ciphertext.startsWith(AES_PREFIX)) {
    throw new Error("Unsupported encrypted token format.");
  }
  const parts = ciphertext.slice(AES_PREFIX.length).split(":");
  if (parts.length !== 3) {
    throw new Error("Malformed encrypted token payload.");
  }
  const [ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, "base64url");
  const tag = Buffer.from(tagB64, "base64url");
  const data = Buffer.from(dataB64, "base64url");
  const key = deriveAesKey();
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
  return decrypted.toString("utf8");
}

export interface OAuthStatePayload {
  userId: string;
  nonce: string;
  ts: number;
  returnTo: string;
}

/**
 * Create an HMAC-SHA256 signed OAuth state token to prevent CSRF attacks.
 */
export function createSignedOAuthState(userId: string, returnTo = "/field-staff"): string {
  const payload: OAuthStatePayload = {
    userId,
    nonce: crypto.randomBytes(16).toString("hex"),
    ts: Date.now(),
    returnTo: returnTo.startsWith("/") ? returnTo : "/field-staff",
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", deriveHmacKey())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

/**
 * Verify the HMAC-SHA256 signature, expiration, and expected user on an OAuth state token.
 */
export function verifySignedOAuthState(
  stateToken: string,
  expectedUserId?: string
): OAuthStatePayload | null {
  if (!stateToken || !stateToken.includes(".")) return null;
  const [encoded, sig] = stateToken.split(".");
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", deriveHmacKey())
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as OAuthStatePayload;
    if (!parsed.userId || !parsed.nonce || typeof parsed.ts !== "number") return null;
    if (Date.now() - parsed.ts > STATE_TTL_MS || parsed.ts > Date.now() + 60_000) {
      return null;
    }
    if (expectedUserId && parsed.userId !== expectedUserId) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
