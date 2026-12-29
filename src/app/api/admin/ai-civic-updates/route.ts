import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  listAdminAiDetectedUpdates,
  reviewAiDetectedUpdate,
  runAiCivicUpdateDetection,
  type AiUpdateActionInput,
} from "@/lib/ai-civic-updates-service";

export async function GET(req: Request) {
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);
  const refresh = searchParams.get("refresh") === "1";
  const res = await listAdminAiDetectedUpdates(session, refresh);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

export async function POST() {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (session.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const summary = await runAiCivicUpdateDetection();
  const res = await listAdminAiDetectedUpdates(session, false);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json({ ...res, summary });
}

export async function PATCH(req: Request) {
  const session = await getSessionContext();
  const body = (await req.json()) as AiUpdateActionInput;
  if (!body.aiUpdateId || !body.action) {
    return NextResponse.json(
      { error: "aiUpdateId and action are required." },
      { status: 400 }
    );
  }
  const res = await reviewAiDetectedUpdate(session, body);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
