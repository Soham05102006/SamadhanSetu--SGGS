import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { updateCommunicationFlags } from "@/lib/comms-service";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getSessionContext();
  const body = (await req.json()) as { is_read?: boolean; is_archived?: boolean };
  const res = await updateCommunicationFlags(session, id, body);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
