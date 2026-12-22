import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getInternalRequestDetail, replyOrUpdateInternalRequest } from "@/lib/comms-service";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getSessionContext();
  const res = await getInternalRequestDetail(session, id);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getSessionContext();
  const body = (await req.json()) as { replyText?: string; status?: string };
  const res = await replyOrUpdateInternalRequest(session, id, body);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
