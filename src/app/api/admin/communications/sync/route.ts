import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  listEmailThreads,
  sendOrReplyEmail,
  syncIncomingEmails,
  updateEmailFlags,
  type EmailFolderKey,
} from "@/lib/email-sync-service";

export async function GET(req: Request) {
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);
  const folder = (searchParams.get("folder") as EmailFolderKey | "ALL" | null) ?? "ALL";
  const q = searchParams.get("q") ?? undefined;
  const page = Number(searchParams.get("page") ?? 1);
  const pageSize = Number(searchParams.get("pageSize") ?? 25);

  const res = await listEmailThreads(session, { folder, q, page, pageSize });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  const body = (await req.json().catch(() => ({}))) as {
    action?: "SYNC" | "LOAD_OLDER" | "REPLY" | "REPLY_ALL" | "FORWARD" | "COMPOSE";
    folder?: EmailFolderKey | "ALL";
    pageSize?: number;
    threadId?: string;
    toEmail?: string;
    recipientEmail?: string;
    toName?: string;
    recipientName?: string;
    ccEmails?: string;
    subject?: string;
    body?: string;
  };

  if (
    body.action === "REPLY" ||
    body.action === "REPLY_ALL" ||
    body.action === "FORWARD" ||
    body.action === "COMPOSE"
  ) {
    const res = await sendOrReplyEmail(session, {
      mode: body.action,
      threadId: body.threadId,
      toEmail: body.toEmail || body.recipientEmail || "",
      toName: body.toName || body.recipientName,
      ccEmails: body.ccEmails,
      subject: body.subject ?? "",
      body: body.body ?? "",
    });
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.httpStatus });
    }
    return NextResponse.json(res);
  }

  const res = await syncIncomingEmails(session, {
    folder: body.folder ?? "ALL",
    pageSize: body.pageSize ?? 25,
    loadOlder: body.action === "LOAD_OLDER",
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

export async function PATCH(req: Request) {
  const session = await getSessionContext();
  const body = (await req.json()) as {
    threadId?: string;
    emailId?: string;
    is_read?: boolean;
    is_starred?: boolean;
    folder?: EmailFolderKey;
  };
  if (!body.threadId && !body.emailId) {
    return NextResponse.json({ error: "threadId or emailId is required." }, { status: 400 });
  }
  const res = await updateEmailFlags(session, body);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
