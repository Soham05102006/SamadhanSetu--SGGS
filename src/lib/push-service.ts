import crypto from "node:crypto";
import { generateVAPIDKeys, sendNotification, setVapidDetails } from "web-push";
import type { DbClient } from "./db";
import { getDb } from "./db";
import type { SessionContext } from "./types";

interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

let cachedVapidKeys: VapidKeys | null = null;

/**
 * Resolve persistent VAPID keys from environment or PostgreSQL system_settings
 * so Web Push works out of the box locally and on Railway without manual key setup.
 */
export async function getOrCreateVapidKeys(dbClient?: DbClient): Promise<VapidKeys> {
  const envPublic = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPrivate = process.env.VAPID_PRIVATE_KEY?.trim();
  if (envPublic && envPrivate) {
    return { publicKey: envPublic, privateKey: envPrivate };
  }
  if (cachedVapidKeys) return cachedVapidKeys;

  const db = dbClient ?? (await getDb());
  const row = await db
    .prepare("SELECT setting_value FROM system_settings WHERE setting_key = ?")
    .get<{ setting_value: string }>("web_push_vapid_keys");

  if (row?.setting_value) {
    try {
      const parsed = JSON.parse(row.setting_value) as Partial<VapidKeys>;
      if (parsed.publicKey && parsed.privateKey) {
        cachedVapidKeys = { publicKey: parsed.publicKey, privateKey: parsed.privateKey };
        return cachedVapidKeys;
      }
    } catch {
      // Regenerate below if malformed
    }
  }

  const generated = generateVAPIDKeys();
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO system_settings (setting_key, setting_value, category, description, updated_by, updated_at)
       VALUES (?, ?, 'NOTIFICATIONS', ?, 'SYSTEM', ?)
       ON CONFLICT (setting_key) DO NOTHING`
    )
    .run(
      "web_push_vapid_keys",
      JSON.stringify(generated),
      "Auto-generated VAPID keypair for Citizen browser push notifications.",
      now
    );

  // Re-read in case another instance inserted first
  const finalRow = await db
    .prepare("SELECT setting_value FROM system_settings WHERE setting_key = ?")
    .get<{ setting_value: string }>("web_push_vapid_keys");
  if (finalRow?.setting_value) {
    const parsed = JSON.parse(finalRow.setting_value) as VapidKeys;
    cachedVapidKeys = { publicKey: parsed.publicKey, privateKey: parsed.privateKey };
    return cachedVapidKeys;
  }

  cachedVapidKeys = generated;
  return generated;
}

export async function upsertCitizenPushSubscription(
  session: SessionContext,
  subscription: {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  },
  userAgent?: string | null
) {
  if (!session.isAuthenticated || !session.userId || session.role !== "CITIZEN") {
    return { ok: false as const, error: "Citizen authentication required.", httpStatus: 403 as const };
  }
  const endpoint = subscription.endpoint?.trim();
  const p256dh = subscription.keys?.p256dh?.trim();
  const auth = subscription.keys?.auth?.trim();
  if (!endpoint || !p256dh || !auth) {
    return { ok: false as const, error: "Invalid push subscription payload.", httpStatus: 400 as const };
  }

  const db = await getDb();
  const now = new Date().toISOString();
  const subId = `PSB-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;

  await db
    .prepare(
      `INSERT INTO push_subscriptions (
         subscription_id, user_id, role, endpoint, p256dh, auth, user_agent, created_at, updated_at
       ) VALUES (?, ?, 'CITIZEN', ?, ?, ?, ?, ?, ?)
       ON CONFLICT (endpoint) DO UPDATE SET
         user_id = EXCLUDED.user_id,
         role = 'CITIZEN',
         p256dh = EXCLUDED.p256dh,
         auth = EXCLUDED.auth,
         user_agent = EXCLUDED.user_agent,
         updated_at = EXCLUDED.updated_at`
    )
    .run(subId, session.userId, endpoint, p256dh, auth, userAgent?.slice(0, 240) ?? null, now, now);

  return { ok: true as const };
}

export async function removeCitizenPushSubscription(session: SessionContext, endpoint: string) {
  if (!session.isAuthenticated || !session.userId || session.role !== "CITIZEN") {
    return { ok: false as const, error: "Citizen authentication required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  await db
    .prepare("DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?")
    .run(session.userId, endpoint.trim());
  return { ok: true as const };
}

export async function sendCitizenBrowserPush(params: {
  citizenUserId?: string | null;
  title: string;
  body: string;
  url: string;
  tag: string;
}): Promise<{ sent: number; failed: number }> {
  const userId = params.citizenUserId?.trim();
  if (!userId) return { sent: 0, failed: 0 };

  try {
    const db = await getDb();
    const subs = await db
      .prepare(
        `SELECT subscription_id, endpoint, p256dh, auth
         FROM push_subscriptions
         WHERE user_id = ? AND role = 'CITIZEN'`
      )
      .all<{ subscription_id: string; endpoint: string; p256dh: string; auth: string }>(userId);

    if (subs.length === 0) return { sent: 0, failed: 0 };

    const keys = await getOrCreateVapidKeys(db);
    const subject =
      process.env.VAPID_SUBJECT?.trim() ||
      (process.env.SMTP_USER?.trim() ? `mailto:${process.env.SMTP_USER.trim()}` : "mailto:noreply@samadhansetu.in");

    setVapidDetails(subject, keys.publicKey, keys.privateKey);

    const payload = JSON.stringify({
      title: params.title,
      body: params.body,
      url: params.url,
      tag: params.tag,
    });

    let sent = 0;
    let failed = 0;

    await Promise.all(
      subs.map(async (sub) => {
        try {
          await sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            payload,
            { TTL: 86_400 }
          );
          sent += 1;
        } catch (err) {
          failed += 1;
          const statusCode =
            typeof err === "object" && err !== null && "statusCode" in err
              ? Number((err as { statusCode?: unknown }).statusCode)
              : 0;
          // Clean up expired or revoked browser subscriptions automatically
          if (statusCode === 404 || statusCode === 410) {
            await db
              .prepare("DELETE FROM push_subscriptions WHERE subscription_id = ?")
              .run(sub.subscription_id)
              .catch(() => {});
          }
        }
      })
    );

    return { sent, failed };
  } catch {
    return { sent: 0, failed: 0 };
  }
}

export async function listCitizenLiveNotifications(session: SessionContext, sinceIso?: string | null) {
  if (!session.isAuthenticated || !session.userId || session.role !== "CITIZEN") {
    return { ok: false as const, error: "Citizen authentication required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const cutoff = sinceIso?.trim() || new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const rows = await db
    .prepare(
      `SELECT q.notification_id, q.grievance_id, q.event_type, q.subject, q.triggered_at,
              g.status AS current_status, g.subcategory
       FROM email_notification_queue q
       JOIN grievances g ON g.grievance_id = q.grievance_id
       WHERE g.citizen_user_id = ?
         AND q.triggered_at >= ?
       ORDER BY q.triggered_at DESC
       LIMIT 15`
    )
    .all<{
      notification_id: string;
      grievance_id: string;
      event_type: string;
      subject: string;
      triggered_at: string;
      current_status: string;
      subcategory: string;
    }>(session.userId, cutoff);

  const items = rows.map((r) => ({
    notificationId: r.notification_id,
    grievanceId: r.grievance_id,
    eventType: r.event_type,
    title: r.subject.replace(/\s*\|\s*Samadhan Setu$/i, ""),
    body: `${r.grievance_id} (${r.subcategory}) — Status: ${r.current_status}`,
    url: `/citizen?tab=track&id=${encodeURIComponent(r.grievance_id)}`,
    triggeredAt: r.triggered_at,
  }));

  return { ok: true as const, items };
}
