import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { listCitizenLiveNotifications } from "@/lib/push-service";

export async function GET(req: Request) {
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);
  const since = searchParams.get("since");
  const res = await listCitizenLiveNotifications(session, since);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res, { headers: { "Cache-Control": "no-store" } });
}
