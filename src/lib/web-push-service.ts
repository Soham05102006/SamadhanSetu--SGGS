import crypto from "node:crypto";
import { getDb } from "@/lib/db";

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

export function getVapidStatus() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || "";
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || "";
  const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:admin@samadhansetu.local";
  return {
    configured: Boolean(publicKey && privateKey),
    publicKey: publicKey || null,
    subject,
  };
}

export async function savePushSubscription(params: {
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string | null;
}) {
  const db = await getDb();
  const nowIso = new Date().toISOString();
  const subId = `PSUB-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;

  await db.run(
    `INSERT INTO push_subscriptions (
       subscription_id, user_id, endpoint, p256dh, auth, user_agent, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (endpoint) DO UPDATE SET
       user_id = EXCLUDED.user_id,
       p256dh = EXCLUDED.p256dh,
       auth = EXCLUDED.auth,
       user_agent = EXCLUDED.user_agent,
       updated_at = EXCLUDED.updated_at`,
    subId,
    params.userId,
    params.endpoint,
    params.p256dh,
    params.auth,
    params.userAgent ?? null,
    nowIso,
    nowIso
  );

  return { ok: true };
}

export async function removePushSubscription(userId: string, endpoint?: string) {
  const db = await getDb();
  if (endpoint) {
    await db.run(
      `DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?`,
      userId,
      endpoint
    );
  } else {
    await db.run(
      `DELETE FROM push_subscriptions WHERE user_id = ?`,
      userId
    );
  }
  return { ok: true };
}

export async function sendWebPushToUser(
  userId: string,
  payload: PushPayload
): Promise<{ sent: number; failed: number; skippedReason?: string }> {
  const vapid = getVapidStatus();
  if (!vapid.configured || !vapid.publicKey) {
    return { sent: 0, failed: 0, skippedReason: "VAPID keys not configured." };
  }

  let webPush: {
    setVapidDetails: (subject: string, pub: string, priv: string) => void;
    sendNotification: (sub: unknown, body: string) => Promise<unknown>;
  };

  try {
    // Dynamic import so builds succeed cleanly even if optional 'web-push' is not installed yet
    const modName = "web-push";
    webPush = (await import(/* webpackIgnore: true */ modName)) as typeof webPush;
  } catch {
    return { sent: 0, failed: 0, skippedReason: "Optional package 'web-push' is not installed." };
  }

  webPush.setVapidDetails(
    vapid.subject,
    vapid.publicKey,
    process.env.VAPID_PRIVATE_KEY!.trim()
  );

  const db = await getDb();
  const subs = await db.all<{
    subscription_id: string;
    endpoint: string;
    p256dh: string;
    auth: string;
  }>(
    `SELECT subscription_id, endpoint, p256dh, auth
     FROM push_subscriptions
     WHERE user_id = ?`,
    userId
  );

  let sent = 0;
  let failed = 0;

  for (const sub of subs) {
    try {
      await webPush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        JSON.stringify(payload)
      );
      sent += 1;
    } catch (err) {
      failed += 1;
      const statusCode = (err as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) {
        await db.run(`DELETE FROM push_subscriptions WHERE subscription_id = ?`, sub.subscription_id);
      }
    }
  }

  return { sent, failed };
}
