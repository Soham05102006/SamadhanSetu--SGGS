import type { DbClient } from "./db";

/**
 * Normalizes an Indian mobile number to its canonical 10-digit form.
 * Handles spaces, hyphens, parentheses, leading +91, 91, or 0.
 * Returns null if the input does not represent a valid 10-digit mobile number.
 */
export function normalizeMobileNumber(raw: string): string | null {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length === 10) return digits;
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  return null;
}

export const DUPLICATE_MOBILE_MESSAGE =
  "This mobile number is already registered. Please log in or use a different mobile number.";

/**
 * Checks whether a normalized 10-digit mobile number is already registered
 * on any user account (excluding `excludeUserId` for self-profile updates).
 */
export async function isMobileNumberRegistered(
  db: DbClient,
  normalized10Digit: string,
  excludeUserId?: string | null
): Promise<boolean> {
  const sql = excludeUserId
    ? `SELECT user_id FROM users
       WHERE RIGHT(REGEXP_REPLACE(COALESCE(mobile_demo, ''), '[^0-9]', '', 'g'), 10) = ?
         AND user_id <> ?
       LIMIT 1`
    : `SELECT user_id FROM users
       WHERE RIGHT(REGEXP_REPLACE(COALESCE(mobile_demo, ''), '[^0-9]', '', 'g'), 10) = ?
       LIMIT 1`;
  const row = excludeUserId
    ? await db.prepare(sql).get(normalized10Digit, excludeUserId)
    : await db.prepare(sql).get(normalized10Digit);
  return Boolean(row);
}
