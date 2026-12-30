import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  getHotspotDetailForAdmin,
  updateHotspotStatus,
} from "@/lib/hotspots/hotspot-engine";
import type { HotspotStatus } from "@/lib/hotspots/hotspot-types";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden: ADMIN role required." }, { status: 403 });
  }

  const { id } = await context.params;
  const result = await getHotspotDetailForAdmin(session, id);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.httpStatus });
  }
  return NextResponse.json(result);
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden: ADMIN role required." }, { status: 403 });
  }

  const { id } = await context.params;
  const body = (await req.json().catch(() => ({}))) as {
    status?: HotspotStatus;
    note?: string;
  };
  if (!body.status) {
    return NextResponse.json({ error: "status is required." }, { status: 400 });
  }

  const result = await updateHotspotStatus(session, id, body.status, body.note);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.httpStatus });
  }
  return NextResponse.json(result);
}
