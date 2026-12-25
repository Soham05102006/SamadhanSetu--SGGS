import crypto from "node:crypto";

export const GUEST_INTERVIEW_COOKIE = "samadhan_guest_interview";

function getGuestSecret(): string {
  return (
    process.env.INTERVIEW_SESSION_SECRET?.trim() ||
    process.env.TOKEN_ENCRYPTION_KEY?.trim() ||
    "samadhansetu-interviewer-guest-secret-v1"
  );
}

function signGuestId(guestId: string): string {
  const sig = crypto
    .createHmac("sha256", getGuestSecret())
    .update(guestId)
    .digest("hex")
    .slice(0, 32);
  return `${guestId}.${sig}`;
}

export function verifySignedGuestToken(rawCookie: string | undefined | null): string | null {
  if (!rawCookie || typeof rawCookie !== "string") return null;
  const parts = rawCookie.trim().split(".");
  if (parts.length !== 2) return null;
  const [guestId, sig] = parts;
  if (!guestId || !sig || guestId.length < 8) return null;
  const expected = signGuestId(guestId).split(".")[1];
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return null;
  return crypto.timingSafeEqual(a, b) ? guestId : null;
}

export function resolveInterviewOwner(params: {
  userId?: string | null;
  guestCookie?: string | null;
  issueGuestIfMissing?: boolean;
}): {
  ownerToken: string | null;
  newGuestCookieValue?: string;
} {
  if (params.userId) {
    return { ownerToken: `user:${params.userId}` };
  }
  const verifiedGuest = verifySignedGuestToken(params.guestCookie);
  if (verifiedGuest) {
    return { ownerToken: `guest:${verifiedGuest}` };
  }
  if (params.issueGuestIfMissing) {
    const newGuestId = `GST-${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    return {
      ownerToken: `guest:${newGuestId}`,
      newGuestCookieValue: signGuestId(newGuestId),
    };
  }
  return { ownerToken: null };
}
