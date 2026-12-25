import nodemailer from "nodemailer";

export function createBoundedSmtpTransporter() {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const port = Number(process.env.SMTP_PORT || 587);

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 12_000,
  });
}

export async function sendEmailSmart(params: {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
  from?: string;
  replyTo?: string;
  headers?: Record<string, string>;
}): Promise<{ ok: boolean; messageId?: string; error?: string }> {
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
      return { ok: true, messageId: data.messageId || `brevo-${Date.now()}` };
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
      return { ok: true, messageId: data.id || `resend-${Date.now()}` };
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
      error: "Email provider not configured (set RESEND_API_KEY for cloud HTTPS delivery, or SMTP_HOST/SMTP_USER/SMTP_PASS).",
    };
  }

  try {
    const transporter = createBoundedSmtpTransporter();
    const info = await transporter.sendMail({
      from: fromAddr,
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: params.html,
      replyTo: params.replyTo,
      headers: params.headers,
    });
    return { ok: true, messageId: info.messageId || `smtp-${Date.now()}` };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "SMTP delivery failed.";
    return { ok: false, error: msg.slice(0, 240) };
  }
}
