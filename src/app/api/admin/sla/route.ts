import { NextResponse } from "next/server";
import { getAdminSlaOverview } from "@/lib/admin-service";
import { getSessionContext } from "@/lib/auth";
import { listSlaEscalationRules, upsertSlaEscalationRule } from "@/lib/org-config-service";

export async function GET() {
  const session = await getSessionContext();
  const [res, rulesRes] = await Promise.all([
    getAdminSlaOverview(session),
    listSlaEscalationRules(session),
  ]);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json({
    ...res,
    rules: rulesRes.ok ? rulesRes.rules : [],
  });
}

export async function PATCH(req: Request) {
  const session = await getSessionContext();
  const body = (await req.json()) as Parameters<typeof upsertSlaEscalationRule>[1];
  const res = await upsertSlaEscalationRule(session, body);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  const rulesRes = await listSlaEscalationRules(session);
  return NextResponse.json({ ok: true, rules: rulesRes.ok ? rulesRes.rules : [] });
}
