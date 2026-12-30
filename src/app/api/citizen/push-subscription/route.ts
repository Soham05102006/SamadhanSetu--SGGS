import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  getOrCreateVapidKeys,
  removeCitizenPushSubscription,
  sendCitizenBrowserPush,
  upsertCitizenPushSubscription,
} from "@/lib/push-service";

export async function GET() {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId || session.role !== "CITIZEN") {
    return NextResponse.json({ error: "Citizen authentication required." }, { status: 403 });
  }

  const db = await getDb();
  const [keys, subCountRow] = await Promise.all([
    getOrCreateVapidKeys(db),
    db
      .prepare("SELECT COUNT(*) as cnt FROM push_subscriptions WHERE user_id = ? AND role = 'CITIZEN'")
      .get<{ cnt: number }>(session.userId),
  ]);

  return NextResponse.json({
    ok: true,
    publicKey: keys.publicKey,
    subscribedCount: Number(subCountRow?.cnt ?? 0),
  });
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId || session.role !== "CITIZEN") {
    return NextResponse.json({ error: "Citizen authentication required." }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    subscription?: {
      endpoint?: string;
      keys?: { p256dh?: string; auth?: string };
    };
    sendTest?: boolean;
  };

  if (body.sendTest && !body.subscription) {
    const pushed = await sendCitizenBrowserPush({
      citizenUserId: session.userId,
      title: "SamadhanSetu Alerts Active",
      body: "You will now receive live desktop and mobile Chrome alerts for your complaints.",
      url: "/citizen?tab=track",
      tag: `samadhan-welcome-${session.userId}`,
    });
    return NextResponse.json({ ok: true, ...pushed });
  }

  if (!body.subscription?.endpoint || !body.subscription?.keys?.p256dh || !body.subscription?.keys?.auth) {
    return NextResponse.json({ error: "Invalid push subscription." }, { status: 400 });
  }

  const res = await upsertCitizenPushSubscription(
    session,
    {
      endpoint: body.subscription.endpoint,
      keys: {
        p256dh: body.subscription.keys.p256dh,
        auth: body.subscription.keys.auth,
      },
    },
    req.headers.get("user-agent")
  );
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const session = await getSessionContext();
  const body = (await req.json().catch(() => ({}))) as { endpoint?: string };
  if (!body.endpoint) {
    return NextResponse.json({ error: "endpoint is required." }, { status: 400 });
  }
  const res = await removeCitizenPushSubscription(session, body.endpoint);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json({ ok: true });
}
