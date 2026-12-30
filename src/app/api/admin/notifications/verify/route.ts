import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createBoundedSmtpTransporter, sendEmailSmart } from "@/lib/mail-transport";
import { getDb } from "@/lib/db";
import { enqueueCitizenStatusNotification } from "@/lib/notification-service";

function getEmailProviderStatus() {
  return {
    brevoConfigured: Boolean(process.env.BREVO_API_KEY?.trim()),
    resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
    smtpConfigured: Boolean(
      process.env.SMTP_HOST?.trim() &&
        process.env.SMTP_USER?.trim() &&
        process.env.SMTP_PASS?.trim()
    ),
    smtpHost: process.env.SMTP_HOST?.trim() || null,
    smtpPort: Number(process.env.SMTP_PORT || 587),
    senderConfigured: Boolean(
      process.env.SMTP_FROM?.trim() ||
        process.env.BREVO_SENDER_EMAIL?.trim() ||
        process.env.RESEND_FROM?.trim() ||
        process.env.SMTP_USER?.trim()
    ),
  };
}

export async function GET() {
  const session = await getSessionContext();
  if (session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden: Admin role required." }, { status: 403 });
  }

  const status = getEmailProviderStatus();
  let smtpVerified = false;
  let verifyError: string | null = null;

  if (status.smtpConfigured) {
    try {
      const transporter = createBoundedSmtpTransporter();
      await transporter.verify();
      smtpVerified = true;
    } catch (err) {
      verifyError = err instanceof Error ? err.message : "SMTP verification failed.";
    }
  }

  return NextResponse.json({
    ok: true,
    ...status,
    smtpVerified,
    verifyError,
  });
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  if (session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden: Admin role required." }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    action?: "TEST_EMAIL" | "SEND_SLA_REMINDERS";
    to?: string;
  };

  if (body.action === "SEND_SLA_REMINDERS") {
    const db = await getDb();
    const todayStr = new Date().toISOString().slice(0, 10);

    const approaching = await db.all<{
      grievance_id: string;
      status: string;
      category: string | null;
      department_name: string | null;
      submission_date: string;
      sla_days: number;
      citizen_contact: string | null;
      citizen_name: string | null;
      citizen_user_id: string | null;
      language: string | null;
    }>(
      `SELECT g.grievance_id, g.status, g.category, d.department_name,
              g.submission_date, g.sla_days,
              g.citizen_contact, g.citizen_name, g.citizen_user_id, g.language
       FROM grievances g
       LEFT JOIN departments d ON d.department_id = g.department_id
       WHERE COALESCE(g.is_quarantined, 0) = 0
         AND UPPER(COALESCE(g.status, '')) NOT IN ('RESOLVED', 'CLOSED', 'REJECTED')
         AND (CURRENT_DATE - g.submission_date::date) BETWEEN GREATEST(0, COALESCE(g.sla_days, 7) - 2) AND COALESCE(g.sla_days, 7)
       LIMIT 50`
    );

    let queued = 0;
    for (const row of approaching) {
      const citizenEmail = row.citizen_contact?.includes("@") ? row.citizen_contact : null;
      await enqueueCitizenStatusNotification({
        grievanceId: row.grievance_id,
        eventType: "STATUS_UPDATED",
        currentStatus: row.status,
        category: row.category || "General",
        departmentName: row.department_name,
        summaryMessage: `SLA deadline reminder: grievance ${row.grievance_id} (${row.sla_days}-day SLA from ${row.submission_date}) is approaching due date.`,
        nextExpectedStep: "Department officer is expected to resolve or update this case before the deadline.",
        citizenEmail,
        citizenName: row.citizen_name,
        citizenUserId: row.citizen_user_id,
        language: row.language,
        idempotencyBucket: `sla-reminder-${todayStr}`,
      });
      queued += 1;
    }

    return NextResponse.json({ ok: true, scanned: approaching.length, queued });
  }

  const recipient = body.to?.trim();
  if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    return NextResponse.json({ error: "Valid recipient email address ('to') is required." }, { status: 400 });
  }

  const sent = await sendEmailSmart({
    to: recipient,
    subject: "Samadhan Setu – SMTP Configuration Test",
    text: `Hello,\n\nThis is a live email verification test triggered by ${session.actorName || session.userId || "Admin"} on ${new Date().toISOString()}.\n\nSamadhan Setu Civic Grievance Portal`,
    html: `<div style="font-family:system-ui,sans-serif;max-width:520px;padding:20px;border:1px solid #e2e8f0;border-radius:10px;">
      <h2 style="color:#142B4A;margin:0 0 10px;">Samadhan Setu – Email Delivery Test</h2>
      <p style="color:#334155;font-size:14px;">This confirms your email notification transport is configured and delivering messages correctly.</p>
      <p style="color:#64748B;font-size:12px;">Triggered by: ${session.actorName || session.userId || "Admin"} • ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</p>
    </div>`,
  });

  if (!sent.ok) {
    return NextResponse.json({ ok: false, error: sent.error }, { status: 502 });
  }
  return NextResponse.json({ ok: true, messageId: sent.messageId });
}
