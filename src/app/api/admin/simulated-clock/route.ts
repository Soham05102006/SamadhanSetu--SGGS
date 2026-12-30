import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  advanceSimulatedClock,
  evaluateMissedDeadlines,
  getSimulatedClockState,
  resetSimulatedClock,
} from "@/lib/escalation-service";

export async function GET() {
  const session = await getSessionContext();
  if (!session.isAuthenticated || session.role === "CITIZEN") {
    return NextResponse.json({ error: "Forbidden: staff or Admin role required." }, { status: 403 });
  }
  const clock = await getSimulatedClockState();
  return NextResponse.json({ ok: true, clock }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || session.role === "CITIZEN") {
    return NextResponse.json({ error: "Forbidden: staff or Admin role required." }, { status: 403 });
  }
  if (session.isSupervisory && session.readOnly) {
    return NextResponse.json(
      { error: "Read-only Admin Supervisory Mode: return to Admin to operate simulated clock." },
      { status: 403 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    action?: "ADVANCE" | "RESET" | "EVALUATE";
    addHours?: number;
    grievanceId?: string;
    evaluateNow?: boolean;
  };

  if (body.action === "RESET") {
    const res = await resetSimulatedClock(session);
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.httpStatus });
    }
    return NextResponse.json({ ok: true, clock: res.clock }, { headers: { "Cache-Control": "no-store" } });
  }

  if (body.action === "EVALUATE") {
    const evalRes = await evaluateMissedDeadlines(
      body.grievanceId ? { grievanceId: body.grievanceId } : undefined
    );
    return NextResponse.json(evalRes, { headers: { "Cache-Control": "no-store" } });
  }

  if (body.action === "ADVANCE") {
    const advRes = await advanceSimulatedClock(session, Number(body.addHours ?? 24));
    if (!advRes.ok) {
      return NextResponse.json({ error: advRes.error }, { status: advRes.httpStatus });
    }
    const evalRes =
      body.evaluateNow !== false
        ? await evaluateMissedDeadlines(body.grievanceId ? { grievanceId: body.grievanceId } : undefined)
        : null;
    return NextResponse.json(
      {
        ok: true,
        clock: evalRes?.clock ?? advRes.clock,
        evaluation: evalRes,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    { error: "Unsupported action. Use ADVANCE, RESET, or EVALUATE." },
    { status: 400 }
  );
}
