import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { createInternalRequest, listInternalRequests } from "@/lib/comms-service";

export async function GET(req: Request) {
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);
  const boxParam = searchParams.get("box");
  const box =
    boxParam === "inbox" || boxParam === "sent" ? boxParam : "all";
  const res = await listInternalRequests(session, {
    box,
    status: searchParams.get("status") ?? undefined,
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
    subject?: string;
    description?: string;
    category?: string;
    recipientUserId?: string;
    priority?: string;
    relatedGrievanceId?: string;
    deadline?: string;
  };
  const res = await createInternalRequest(session, {
    subject: body.subject ?? "",
    description: body.description ?? "",
    category: body.category ?? "General Request",
    recipientUserId: body.recipientUserId ?? "",
    priority: body.priority,
    relatedGrievanceId: body.relatedGrievanceId,
    deadline: body.deadline,
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res, { status: 201 });
}
