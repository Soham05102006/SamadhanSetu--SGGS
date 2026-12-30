import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { dispatchTelecomAlert, getTelecomDashboardStats, type TelecomChannel } from "@/lib/telecom-service";

export async function GET() {
  const session = await getSessionContext();
  if (session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden: Admin role required." }, { status: 403 });
  }
  const data = await getTelecomDashboardStats();
  return NextResponse.json({ ok: true, ...data });
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  if (session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden: Admin role required." }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    channel?: TelecomChannel;
    phone?: string;
    message?: string;
    grievanceId?: string;
    eventType?: string;
  };

  if (body.channel !== "SMS" && body.channel !== "VOICE_CALL") {
    return NextResponse.json({ error: "channel must be 'SMS' or 'VOICE_CALL'." }, { status: 400 });
  }
  const phone = body.phone?.trim();
  const message = body.message?.trim();
  if (!phone || !message) {
    return NextResponse.json({ error: "phone and message are required." }, { status: 400 });
  }

  const res = await dispatchTelecomAlert({
    channel: body.channel,
    phone,
    message,
    eventType: body.eventType || "ADMIN_MANUAL",
    grievanceId: body.grievanceId ?? null,
  });

  return NextResponse.json(res, { status: res.ok ? 200 : 503 });
}
