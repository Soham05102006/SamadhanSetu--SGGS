import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  dispatchCommunication,
  getCommunicationCenterData,
  updateUserNotificationPreferences,
} from "@/lib/settings-service";

export async function GET() {
  const session = await getSessionContext();
  const res = await getCommunicationCenterData(session);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  const body = (await req.json()) as {
    audienceType?: "CITIZEN" | "CATEGORY_OFFICER" | "DEPT_OFFICER" | "ALL_STAFF" | "ANNOUNCEMENT";
    recipientUserId?: string;
    channel?: "PORTAL_INBOX" | "EMAIL" | "WHATSAPP";
    subject?: string;
    body?: string;
    relatedGrievanceId?: string;
  };
  const res = await dispatchCommunication(session, {
    audienceType: body.audienceType ?? "ANNOUNCEMENT",
    recipientUserId: body.recipientUserId,
    channel: body.channel ?? "PORTAL_INBOX",
    subject: body.subject ?? "",
    body: body.body ?? "",
    relatedGrievanceId: body.relatedGrievanceId,
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res, { status: 201 });
}

export async function PATCH(req: Request) {
  const session = await getSessionContext();
  const body = (await req.json()) as {
    userId?: string;
    portal_inbox_enabled?: boolean;
    email_enabled?: boolean;
    whatsapp_enabled?: boolean;
    sla_alerts_enabled?: boolean;
    announcements_enabled?: boolean;
  };
  if (!body.userId) {
    return NextResponse.json({ error: "userId is required." }, { status: 400 });
  }
  const res = await updateUserNotificationPreferences(session, {
    userId: body.userId,
    portal_inbox_enabled: body.portal_inbox_enabled,
    email_enabled: body.email_enabled,
    whatsapp_enabled: body.whatsapp_enabled,
    sla_alerts_enabled: body.sla_alerts_enabled,
    announcements_enabled: body.announcements_enabled,
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
