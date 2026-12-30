import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getTaskTransferHistory } from "@/lib/task-dependency-service";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ taskId: string }> }
) {
  const { taskId } = await context.params;
  const session = await getSessionContext();
  const res = await getTaskTransferHistory(session, decodeURIComponent(taskId).trim());
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res, { headers: { "Cache-Control": "no-store" } });
}
