import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { listOfficialCommunications, sendOfficialCommunication } from "@/lib/comms-service";

export async function GET(req: Request) {
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);
  const rawBox = searchParams.get("box");
  const box =
    rawBox === "sent" ||
    rawBox === "unread" ||
    rawBox === "archived" ||
    rawBox === "announcements"
      ? rawBox
      : "inbox";
  const res = listOfficialCommunications(session, {
    box,
    q: searchParams.get("q") ?? undefined,
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  const body = (await req.json()) as {
    commType?: "DIRECT" | "ANNOUNCEMENT";
    subject?: string;
    body?: string;
    recipientUserId?: string;
    departmentId?: string;
    parentCommId?: string;
  };
  const res = sendOfficialCommunication(session, {
    commType: body.commType === "ANNOUNCEMENT" ? "ANNOUNCEMENT" : "DIRECT",
    subject: body.subject ?? "",
    body: body.body ?? "",
    recipientUserId: body.recipientUserId,
    departmentId: body.departmentId,
    parentCommId: body.parentCommId,
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res, { status: 201 });
}
