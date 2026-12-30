import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  getVapidStatus,
  removePushSubscription,
  savePushSubscription,
  sendWebPushToUser,
} from "@/lib/web-push-service";

export async function GET() {
  const vapid = getVapidStatus();
  return NextResponse.json({
    ok: true,
    configured: vapid.configured,
    publicKey: vapid.publicKey,
  });
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const userId = session.userId;

  const body = (await req.json().catch(() => ({}))) as {
    action?: "SUBSCRIBE" | "TEST";
    subscription?: {
      endpoint?: string;
      keys?: { p256dh?: string; auth?: string };
    };
  };

  if (body.action === "TEST") {
    const res = await sendWebPushToUser(userId, {
      title: "Samadhan Setu – Notification Test",
      body: "Browser push notifications are active for your account.",
      url: "/citizen?tab=track",
      tag: "samadhan-test",
    });
    return NextResponse.json({ ok: res.sent > 0, ...res });
  }

  const endpoint = body.subscription?.endpoint?.trim();
  const p256dh = body.subscription?.keys?.p256dh?.trim();
  const auth = body.subscription?.keys?.auth?.trim();

  if (!endpoint || !p256dh || !auth) {
    return NextResponse.json(
      { error: "Valid push subscription (endpoint, keys.p256dh, keys.auth) is required." },
      { status: 400 }
    );
  }

  const res = await savePushSubscription({
    userId,
    endpoint,
    p256dh,
    auth,
    userAgent: req.headers.get("user-agent"),
  });
  return NextResponse.json(res);
}

export async function DELETE(req: Request) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as { endpoint?: string };
  const res = await removePushSubscription(session.userId, body.endpoint);
  return NextResponse.json(res);
}
