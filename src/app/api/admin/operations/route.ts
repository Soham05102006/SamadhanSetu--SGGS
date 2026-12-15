import { NextResponse } from "next/server";
import { getAdminOperationsData } from "@/lib/admin-service";
import { getSessionContext } from "@/lib/auth";

export async function GET(req: Request) {
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);
  const rawKind = searchParams.get("kind");
  const kind =
    rawKind === "notifications" ||
    rawKind === "traces" ||
    rawKind === "audit" ||
    rawKind === "system_audit"
      ? rawKind
      : "work_orders";
  const page = Number(searchParams.get("page") ?? 1);
  const pageSize = Number(searchParams.get("pageSize") ?? 15);
  const q = searchParams.get("q") ?? undefined;
  const action = searchParams.get("action") ?? undefined;
  const actorRole = searchParams.get("actorRole") ?? undefined;

  const res = getAdminOperationsData(session, kind, page, pageSize, { q, action, actorRole });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

