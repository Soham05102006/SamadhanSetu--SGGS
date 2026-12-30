import nodemailer from "nodemailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport";

export function createBoundedSmtpTransporter(overridePort?: number) {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const port = overridePort ?? Number(process.env.SMTP_PORT || 587);

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 12_000,
    // Prefer IPv4 to avoid cloud/ISP IPv6 blackholes on smtp.gmail.com
    family: 4,
    tls: host ? { servername: host } : undefined,
  } as SMTPTransport.Options);
}

export function isEmailDeliveryConfigured(): boolean {
  return Boolean(
    process.env.BREVO_API_KEY?.trim() ||
      process.env.RESEND_API_KEY?.trim() ||
      (process.env.SMTP_HOST?.trim() &&
        process.env.SMTP_USER?.trim() &&
        process.env.SMTP_PASS?.trim())
  );
}

export async function sendEmailSmart(params: {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
  from?: string;
  replyTo?: string;
  cc?: string;
  headers?: Record<string, string>;
}): Promise<{ ok: boolean; messageId?: string; provider?: string; error?: string }> {
  const brevoKey = process.env.BREVO_API_KEY?.trim();
  if (brevoKey) {
    const senderEmail =
      process.env.BREVO_SENDER_EMAIL?.trim() ||
      process.env.SMTP_USER?.trim() ||
      "noreply@samadhansetu.local";
    const senderName = process.env.BREVO_SENDER_NAME?.trim() || "Samadhan Setu";
    const toList = (Array.isArray(params.to) ? params.to : [params.to]).map((email) => ({ email }));
    try {
      const resp = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": brevoKey,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({
          sender: { name: senderName, email: senderEmail },
          to: toList,
          ...(params.cc
            ? {
                cc: params.cc
                  .split(",")
                  .map((e) => e.trim())
                  .filter(Boolean)
                  .map((email) => ({ email })),
              }
            : {}),
          subject: params.subject,
          textContent: params.text,
          ...(params.html ? { htmlContent: params.html } : {}),
          ...(params.replyTo ? { replyTo: { email: params.replyTo } } : {}),
          ...(params.headers ? { headers: params.headers } : {}),
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as { messageId?: string; message?: string };
      if (!resp.ok) {
        return { ok: false, error: data.message || `Brevo HTTP ${resp.status}` };
      }
      return { ok: true, provider: "Brevo HTTPS", messageId: data.messageId || `brevo-${Date.now()}` };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : "Brevo delivery failed." };
    }
  }

  const resendKey = process.env.RESEND_API_KEY?.trim();
  const explicitResendFrom = process.env.RESEND_FROM?.trim();
  const candidateFrom =
    params.from?.trim() ||
    process.env.SMTP_FROM?.trim() ||
    (process.env.SMTP_USER?.trim() ? `"Samadhan Setu" <${process.env.SMTP_USER.trim()}>` : "");

  if (resendKey) {
    const isUnverifiableFreeOrLocal = /@(gmail\.com|yahoo\.com|outlook\.com|hotmail\.com|samadhansetu\.local)>?$/i.test(
      candidateFrom
    );
    const resendFrom =
      explicitResendFrom ||
      (!isUnverifiableFreeOrLocal && candidateFrom ? candidateFrom : "Samadhan Setu <onboarding@resend.dev>");
    try {
      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({
          from: resendFrom,
          to: Array.isArray(params.to) ? params.to : [params.to],
          ...(params.cc
            ? {
                cc: params.cc
                  .split(",")
                  .map((e) => e.trim())
                  .filter(Boolean),
              }
            : {}),
          subject: params.subject,
          text: params.text,
          ...(params.html ? { html: params.html } : {}),
          ...(params.replyTo ? { reply_to: params.replyTo } : {}),
          ...(params.headers ? { headers: params.headers } : {}),
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!resp.ok) {
        return { ok: false, error: data.message || `Resend HTTP ${resp.status}` };
      }
      return { ok: true, provider: "Resend HTTPS", messageId: data.id || `resend-${Date.now()}` };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : "Resend delivery failed." };
    }
  }

  const fromAddr = candidateFrom || "Samadhan Setu <noreply@samadhansetu.local>";

  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  if (!host || !user || !pass) {
    return {
      ok: false,
      error: "Email provider not configured (set RESEND_API_KEY / BREVO_API_KEY for cloud HTTPS delivery, or SMTP_HOST/SMTP_USER/SMTP_PASS).",
    };
  }

  const primaryPort = Number(process.env.SMTP_PORT || 587);
  const portsToTry = primaryPort === 465 ? [465, 587] : [primaryPort, 465];
  let lastError = "SMTP delivery failed.";

  for (const port of portsToTry) {
    try {
      const transporter = createBoundedSmtpTransporter(port);
      const info = await transporter.sendMail({
        from: fromAddr,
        to: params.to,
        cc: params.cc,
        subject: params.subject,
        text: params.text,
        html: params.html,
        replyTo: params.replyTo,
        headers: params.headers,
      });
      return {
        ok: true,
        provider: `SMTP (${host}:${port})`,
        messageId: info.messageId || `smtp-${Date.now()}`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "SMTP delivery failed.";
      lastError = msg;
      const isTimeoutOrNet =
        /timeout|timed out|ETIMEDOUT|ECONNREFUSED|ENETUNREACH|EHOSTUNREACH|ECONNRESET|socket close/i.test(
          msg
        );
      if (!isTimeoutOrNet) {
        return { ok: false, error: msg.slice(0, 240) };
      }
    }
  }

  const cloudHint = /timeout|timed out|ETIMEDOUT/i.test(lastError)
    ? " (If hosted on Railway/cloud that blocks outbound SMTP ports 587/465, configure BREVO_API_KEY or RESEND_API_KEY over HTTPS.)"
    : "";
  return { ok: false, error: `${lastError}${cloudHint}`.slice(0, 320) };
}
