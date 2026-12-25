import crypto from "node:crypto";

export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) return false;
  const expected = Buffer.from(hexDigest, "hex");
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

/**
 * Non-blocking scrypt verification on Node's libuv threadpool so concurrent logins
 * do not stall the event loop.
 */
export function verifyPasswordScryptAsync(
  password: string,
  storedHash: string
): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = storedHash.split("$");
    if (parts.length !== 3 || parts[0] !== "scrypt") {
      resolve(false);
      return;
    }
    const [, salt, hexDigest] = parts;
    if (!salt || !hexDigest) {
      resolve(false);
      return;
    }
    const expected = Buffer.from(hexDigest, "hex");
    crypto.scrypt(password, salt, 64, (err, actual) => {
      if (err || expected.length !== actual.length) {
        resolve(false);
        return;
      }
      resolve(crypto.timingSafeEqual(expected, actual));
    });
  });
}

export function getSeededDemoPassword(userId: string): string | null {
  if (userId === "USR-ADMIN-01") return "Admin@Nanded2026";
  if (userId === "USR-CAT-INFRA") return "Infra@2026";
  if (userId === "USR-CAT-SAFETY") return "Safety@2026";
  if (userId === "USR-CAT-CIVIC") return "Civic@2026";
  if (/^USR-OFF-(D\d{3})$/i.test(userId)) {
    const match = userId.toUpperCase().match(/^USR-OFF-(D\d{3})$/);
    if (match) return `Officer@${match[1]}!`;
  }
  if (/^USR-STAFF-(D\d{3})$/i.test(userId)) {
    const match = userId.toUpperCase().match(/^USR-STAFF-(D\d{3})$/);
    if (match) return `Staff@${match[1]}!`;
  }
  if (/^USR-CITIZEN-\d+$/i.test(userId)) {
    return "Citizen@2026";
  }
  return null;
}
