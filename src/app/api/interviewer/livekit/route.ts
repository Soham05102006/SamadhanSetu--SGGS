import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";

function base64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

/**
 * Self-hosted LiveKit Room Token Endpoint.
 * Generates an HS256 LiveKit access token when LIVEKIT_URL, LIVEKIT_API_KEY,
 * and LIVEKIT_API_SECRET are configured. Returns { configured: false } cleanly otherwise.
 */
export async function POST(req: Request) {
  const session = await getSessionContext();
  const body = (await req.json()) as { sessionId?: string };
  const roomName = `samadhan-${(body.sessionId || "interview").replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const url = process.env.LIVEKIT_URL?.trim();
  const apiKey = process.env.LIVEKIT_API_KEY?.trim();
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();

  if (!url || !apiKey || !apiSecret) {
    return NextResponse.json({
      configured: false,
      mode: "BROWSER_VAD_WEBSPEECH",
      roomName,
    });
  }

  const now = Math.floor(Date.now() / 1000);
  const identity = session.userId || `citizen-${crypto.randomUUID().slice(0, 8)}`;
  const header = base64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64Url(
    JSON.stringify({
      exp: now + 3600,
      iss: apiKey,
      nbf: now,
      sub: identity,
      video: {
        room: roomName,
        roomJoin: true,
        canPublish: true,
        canSubscribe: true,
      },
    })
  );
  const sig = base64Url(
    crypto.createHmac("sha256", apiSecret).update(`${header}.${payload}`).digest()
  );

  return NextResponse.json({
    configured: true,
    mode: "LIVEKIT_SFU",
    url,
    roomName,
    identity,
    token: `${header}.${payload}.${sig}`,
  });
}
