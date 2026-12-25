import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  listEmailNotificationHistory,
  processEmailNotificationQueue,
  retryEmailNotification,
} from "@/lib/notification-service";

export async function GET(req: Request) {
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);
  const res = await listEmailNotificationHistory(session, {
    grievanceId: searchParams.get("grievanceId") ?? undefined,
    status: searchParams.get("status") ?? "ALL",
    limit: Number(searchParams.get("limit") ?? 50),
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  if (session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden: Admin role required." }, { status: 403 });
  }
  const body = (await req.json().catch(() => ({}))) as {
    action?: "RETRY" | "PROCESS_QUEUE";
    notificationId?: string;
  };
  if (body.action === "RETRY" && body.notificationId) {
    const res = await retryEmailNotification(session, body.notificationId);
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.httpStatus });
    }
    return NextResponse.json(res);
  }
  const res = await processEmailNotificationQueue(10);
  return NextResponse.json({ ok: true, ...res });
}
