import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function GET(req: Request) {
  const session = await getSessionContext();
  if (session.role === "CITIZEN" || !session.userId) {
    return NextResponse.json({ error: "Staff or Admin role required." }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const userIdsParam = searchParams.get("userIds") || searchParams.get("userId") || "";
  const userIds = userIdsParam
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (userIds.length === 0) {
    return NextResponse.json({ error: "userId or userIds is required." }, { status: 400 });
  }

  const db = await getDb();
  const placeholders = userIds.map(() => "?").join(", ");
  const keys = await db
    .prepare(
      `SELECT key_id, user_id, device_label, public_key_jwk, fingerprint, created_at, last_used_at
       FROM user_e2ee_keys
       WHERE is_active = 1 AND user_id IN (${placeholders})
       ORDER BY last_used_at DESC`
    )
    .all(...userIds);

  return NextResponse.json({ keys });
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  if (session.role === "CITIZEN" || !session.userId) {
    return NextResponse.json({ error: "Staff or Admin role required." }, { status: 403 });
  }
  if (session.isSupervisory && session.readOnly) {
    return NextResponse.json(
      { error: "Read-only Admin Supervisory Mode: cannot register device keys." },
      { status: 403 }
    );
  }

  const body = (await req.json()) as {
    keyId?: string;
    deviceLabel?: string;
    publicKeyJwk?: JsonWebKey;
    fingerprint?: string;
  };

  if (!body.keyId?.trim() || !body.publicKeyJwk || !body.fingerprint?.trim()) {
    return NextResponse.json(
      { error: "keyId, publicKeyJwk, and fingerprint are required." },
      { status: 400 }
    );
  }

  if (body.publicKeyJwk.kty !== "EC" || body.publicKeyJwk.crv !== "P-256") {
    return NextResponse.json(
      { error: "Only ECDH P-256 public keys are supported." },
      { status: 400 }
    );
  }

  const db = await getDb();
  const now = new Date().toISOString();
  await db.prepare(
    `INSERT INTO user_e2ee_keys (
      key_id, user_id, device_label, public_key_jwk, fingerprint, is_active, created_at, last_used_at
    ) VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    ON CONFLICT(key_id) DO UPDATE SET
      last_used_at = excluded.last_used_at,
      device_label = excluded.device_label,
      is_active = 1`
  ).run(
    body.keyId.trim(),
    session.userId,
    (body.deviceLabel || "Browser Device").trim().slice(0, 80),
    JSON.stringify(body.publicKeyJwk),
    body.fingerprint.trim(),
    now,
    now
  );

  return NextResponse.json({ ok: true, keyId: body.keyId.trim() });
}
