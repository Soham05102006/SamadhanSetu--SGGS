import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { runDemoScenario } from "@/lib/grievance-service";

export async function POST(req: Request) {
  const session = await getSessionContext();
  const body = (await req.json()) as {
    scenarioId?: "ROUTINE_AUTO" | "SENSITIVE_HOLD" | "INCIDENT_SLA_ESCALATION";
  };

  if (
    !body.scenarioId ||
    !["ROUTINE_AUTO", "SENSITIVE_HOLD", "INCIDENT_SLA_ESCALATION"].includes(body.scenarioId)
  ) {
    return NextResponse.json({ error: "Invalid scenarioId" }, { status: 400 });
  }

  const res = await runDemoScenario(session, body.scenarioId);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res, { status: 201 });
}

