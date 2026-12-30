import crypto from "node:crypto";
import { getDb } from "@/lib/db";

export type TelecomChannel = "SMS" | "VOICE_CALL";

export interface TelecomProviderStatus {
  smsConfigured: boolean;
  voiceConfigured: boolean;
  smsProvider: string;
  voiceProvider: string;
  detail: string;
}

export function getTelecomProviderStatus(): TelecomProviderStatus {
  const twilioSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const twilioToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const twilioFrom = process.env.TWILIO_FROM_NUMBER?.trim();
  const exotelSid = process.env.EXOTEL_ACCOUNT_SID?.trim();
  const exotelKey = process.env.EXOTEL_API_KEY?.trim();
  const exotelToken = process.env.EXOTEL_API_TOKEN?.trim();
  const exotelCallerId = process.env.EXOTEL_CALLER_ID?.trim();

  const twilioReady = Boolean(twilioSid && twilioToken && twilioFrom);
  const exotelReady = Boolean(exotelSid && exotelKey && exotelToken && exotelCallerId);

  const smsProvider = twilioReady ? "TWILIO" : exotelReady ? "EXOTEL" : "NOT_CONFIGURED";
  const voiceProvider = twilioReady ? "TWILIO" : exotelReady ? "EXOTEL" : "NOT_CONFIGURED";

  return {
    smsConfigured: twilioReady || exotelReady,
    voiceConfigured: twilioReady || exotelReady,
    smsProvider,
    voiceProvider,
    detail:
      twilioReady || exotelReady
        ? `Live provider configured (${smsProvider}).`
        : "No telephony credentials configured. Set TWILIO_* or EXOTEL_* env vars to enable real SMS & voice calls.",
  };
}

/**
 * Sends a real SMS or automated voice call via Twilio/Exotel when configured.
 * Never returns fake/dummy success when provider credentials are missing.
 */
export async function dispatchTelecomAlert(params: {
  channel: TelecomChannel;
  phone: string;
  message: string;
  eventType: string;
  grievanceId?: string | null;
  recipientUserId?: string | null;
  maxAttempts?: number;
}): Promise<{ ok: boolean; status: string; logId: string; providerMessageId?: string; error?: string }> {
  const db = await getDb();
  const nowIso = new Date().toISOString();
  const logId = `TEL-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
  const providerStatus = getTelecomProviderStatus();
  const provider = params.channel === "SMS" ? providerStatus.smsProvider : providerStatus.voiceProvider;
  const maxAttempts = params.maxAttempts ?? 3;

  const isConfigured =
    params.channel === "SMS" ? providerStatus.smsConfigured : providerStatus.voiceConfigured;

  if (!isConfigured) {
    await db.run(
      `INSERT INTO telecom_logs (
         log_id, channel, provider, grievance_id, recipient_user_id, recipient_phone,
         event_type, message_text, status, attempts, max_attempts, failure_reason, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'FAILED_NOT_CONFIGURED', 0, ?, ?, ?, ?)`,
      logId,
      params.channel,
      provider,
      params.grievanceId ?? null,
      params.recipientUserId ?? null,
      params.phone,
      params.eventType,
      params.message,
      maxAttempts,
      providerStatus.detail,
      nowIso,
      nowIso
    );
    return {
      ok: false,
      status: "FAILED_NOT_CONFIGURED",
      logId,
      error: providerStatus.detail,
    };
  }

  let providerMessageId: string | undefined;
  let failureReason: string | undefined;
  let attempts = 0;

  while (attempts < maxAttempts && !providerMessageId) {
    attempts += 1;
    try {
      if (provider === "TWILIO") {
        const sid = process.env.TWILIO_ACCOUNT_SID!.trim();
        const token = process.env.TWILIO_AUTH_TOKEN!.trim();
        const from = process.env.TWILIO_FROM_NUMBER!.trim();
        const authHeader = "Basic " + Buffer.from(`${sid}:${token}`).toString("base64");

        if (params.channel === "SMS") {
          const resp = await fetch(
            `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
            {
              method: "POST",
              headers: {
                Authorization: authHeader,
                "Content-Type": "application/x-www-form-urlencoded",
              },
              body: new URLSearchParams({ To: params.phone, From: from, Body: params.message }),
              signal: AbortSignal.timeout(10_000),
            }
          );
          const data = (await resp.json().catch(() => ({}))) as { sid?: string; message?: string };
          if (!resp.ok) throw new Error(data.message || `Twilio SMS HTTP ${resp.status}`);
          providerMessageId = data.sid;
        } else {
          const safeXml = params.message.replace(/[<>&'"]/g, "");
          const twiml = `<Response><Say language="en-IN">${safeXml}</Say></Response>`;
          const resp = await fetch(
            `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Calls.json`,
            {
              method: "POST",
              headers: {
                Authorization: authHeader,
                "Content-Type": "application/x-www-form-urlencoded",
              },
              body: new URLSearchParams({ To: params.phone, From: from, Twiml: twiml }),
              signal: AbortSignal.timeout(10_000),
            }
          );
          const data = (await resp.json().catch(() => ({}))) as { sid?: string; message?: string };
          if (!resp.ok) throw new Error(data.message || `Twilio Call HTTP ${resp.status}`);
          providerMessageId = data.sid;
        }
      } else if (provider === "EXOTEL") {
        const sid = process.env.EXOTEL_ACCOUNT_SID!.trim();
        const key = process.env.EXOTEL_API_KEY!.trim();
        const token = process.env.EXOTEL_API_TOKEN!.trim();
        const callerId = process.env.EXOTEL_CALLER_ID!.trim();
        const authHeader = "Basic " + Buffer.from(`${key}:${token}`).toString("base64");

        if (params.channel === "SMS") {
          const resp = await fetch(
            `https://api.exotel.com/v1/Accounts/${encodeURIComponent(sid)}/Sms/send.json`,
            {
              method: "POST",
              headers: {
                Authorization: authHeader,
                "Content-Type": "application/x-www-form-urlencoded",
              },
              body: new URLSearchParams({ From: callerId, To: params.phone, Body: params.message }),
              signal: AbortSignal.timeout(10_000),
            }
          );
          const data = (await resp.json().catch(() => ({}))) as { SMSMessage?: { Sid?: string }; RestException?: { Message?: string } };
          if (!resp.ok) throw new Error(data.RestException?.Message || `Exotel SMS HTTP ${resp.status}`);
          providerMessageId = data.SMSMessage?.Sid || `exotel-sms-${Date.now()}`;
        } else {
          throw new Error("Exotel voice call flow URL (EXOTEL_APP_URL) must be configured for automated calls.");
        }
      }
    } catch (err) {
      failureReason = err instanceof Error ? err.message : "Telecom delivery failed.";
    }
  }

  const finalStatus = providerMessageId ? "DELIVERED" : "FAILED";
  await db.run(
    `INSERT INTO telecom_logs (
       log_id, channel, provider, grievance_id, recipient_user_id, recipient_phone,
       event_type, message_text, status, attempts, max_attempts, provider_message_id, failure_reason, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    logId,
    params.channel,
    provider,
    params.grievanceId ?? null,
    params.recipientUserId ?? null,
    params.phone,
    params.eventType,
    params.message,
    finalStatus,
    attempts,
    maxAttempts,
    providerMessageId ?? null,
    failureReason ?? null,
    nowIso,
    new Date().toISOString()
  );

  return {
    ok: Boolean(providerMessageId),
    status: finalStatus,
    logId,
    providerMessageId,
    error: failureReason,
  };
}

export async function getTelecomDashboardStats() {
  const db = await getDb();
  const counts = await db.get<{
    sms_total: number;
    sms_ok: number;
    sms_failed: number;
    call_total: number;
    call_ok: number;
    call_failed: number;
  }>(
    `SELECT
       COUNT(*) FILTER (WHERE channel = 'SMS') AS sms_total,
       COUNT(*) FILTER (WHERE channel = 'SMS' AND status = 'DELIVERED') AS sms_ok,
       COUNT(*) FILTER (WHERE channel = 'SMS' AND status LIKE 'FAILED%') AS sms_failed,
       COUNT(*) FILTER (WHERE channel = 'VOICE_CALL') AS call_total,
       COUNT(*) FILTER (WHERE channel = 'VOICE_CALL' AND status = 'DELIVERED') AS call_ok,
       COUNT(*) FILTER (WHERE channel = 'VOICE_CALL' AND status LIKE 'FAILED%') AS call_failed
     FROM telecom_logs`
  );

  const logs = await db.all(
    `SELECT log_id, channel, provider, grievance_id, recipient_phone, event_type,
            status, attempts, provider_message_id, failure_reason, created_at
     FROM telecom_logs
     ORDER BY created_at DESC
     LIMIT 50`
  );

  return {
    providerStatus: getTelecomProviderStatus(),
    stats: {
      smsTotal: counts?.sms_total ?? 0,
      smsSuccess: counts?.sms_ok ?? 0,
      smsFailed: counts?.sms_failed ?? 0,
      callsTotal: counts?.call_total ?? 0,
      callsSuccess: counts?.call_ok ?? 0,
      callsFailed: counts?.call_failed ?? 0,
    },
    logs,
  };
}
